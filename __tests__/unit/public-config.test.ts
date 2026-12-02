/**
 * Live public config (GET /config/public?app=patient): adopted safely, defaults when it fails or a
 * value is malformed, features gated with their parents, and the minimum-version check.
 */
jest.doMock('../../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'http://127.0.0.1:9/api/v1', timeoutMs: 2000 },
  LIVE: true,
}))
const pub = jest.fn()
jest.doMock('../../src/services/live/http', () => {
  const actual = jest.requireActual('../../src/services/live/http')
  return { ...actual, api: { ...actual.api, pub } }
})

const cfg = require('../../src/store/appConfig') as typeof import('../../src/store/appConfig')
const { loadPublicConfig } = require('../../src/services/live/publicConfig') as typeof import('../../src/services/live/publicConfig')
const { careRules } = require('../../src/services/live/doctors') as typeof import('../../src/services/live/doctors')
const { ServiceError } = require('../../src/services/errors') as typeof import('../../src/services/errors')

beforeEach(() => {
  pub.mockReset()
  cfg.useAppConfig.setState({ ...cfg.DEFAULT_APP_CONFIG })
})

it('loads the patient app’s config once per call and adopts it, rules included', async () => {
  pub.mockResolvedValue({
    app: { supportPhone: '+91 40 1234 5678', supportEmail: 'care@example.test', minVersion: '1.2.0', websiteUrl: 'https://example.test' },
    maintenance: { enabled: true, message: 'Back at 6 AM' },
    auth: { otpLength: 4, otpResendSeconds: 45 },
    features: { pharmacy: false, 'payments.cash': false },
    rules: { platformFee: 59 },
  })
  await Promise.all([loadPublicConfig(), loadPublicConfig()])
  expect(pub).toHaveBeenCalledTimes(1)
  expect(pub).toHaveBeenCalledWith('config/public?app=patient')
  expect(cfg.useAppConfig.getState()).toMatchObject({
    loaded: true,
    supportPhone: '+91 40 1234 5678',
    supportEmail: 'care@example.test',
    minVersion: '1.2.0',
    websiteUrl: 'https://example.test',
    maintenance: { enabled: true, message: 'Back at 6 AM' },
    otpLength: 4,
    otpResendSeconds: 45,
  })
  expect(cfg.featureOn('pharmacy')).toBe(false)
  expect(cfg.cashAllowed()).toBe(false)
  expect(careRules.platformFee).toBe(59)
})

it('keeps the defaults when the call fails or values are malformed', async () => {
  pub.mockRejectedValueOnce(new ServiceError('unavailable', 'offline'))
  await expect(loadPublicConfig()).rejects.toThrow()
  expect(cfg.useAppConfig.getState()).toMatchObject({ loaded: false, otpLength: 6, supportPhone: cfg.DEFAULT_SUPPORT_PHONE, minVersion: null })
  cfg.adoptPublicConfig({ auth: { otpLength: 40 }, app: { supportPhone: '  ', minVersion: '' }, features: undefined })
  expect(cfg.useAppConfig.getState()).toMatchObject({ otpLength: 6, supportPhone: cfg.DEFAULT_SUPPORT_PHONE, minVersion: null, features: {}, maintenance: { enabled: false } })
})

it('only adopts an https website link (the update screen opens it)', () => {
  for (const bad of ['http://example.test', 'javascript:alert(1)', 'intent://x#Intent;end', 'kdcpatient://s/home', 'file:///etc/hosts', 'https://', ' ', 42]) {
    cfg.adoptPublicConfig({ app: { websiteUrl: bad as string } })
    expect(cfg.useAppConfig.getState().websiteUrl).toBeNull()
  }
  cfg.adoptPublicConfig({ app: { websiteUrl: '  https://kdcplus.in/app  ' } })
  expect(cfg.useAppConfig.getState().websiteUrl).toBe('https://kdcplus.in/app')
})

it('a feature is off when it or a parent is switched off; missing switches are on', () => {
  const f = { diagnostics: false, 'consultations.audio': false }
  expect(cfg.featureOn('diagnostics.home_collection', f)).toBe(false)
  expect(cfg.featureOn('diagnostics', f)).toBe(false)
  expect(cfg.featureOn('pharmacy', f)).toBe(true)
  expect(cfg.modeOn('audio', f)).toBe(false)
  expect(cfg.modeOn('video', f)).toBe(true)
})

it('compares versions numerically', () => {
  expect(cfg.compareVersions('1.10.0', '1.9.9')).toBe(1)
  expect(cfg.compareVersions('1.0', '1.0.0')).toBe(0)
  expect(cfg.isOutdated('1.0.0', '1.0.1')).toBe(true)
  expect(cfg.isOutdated('1.0.0', '1.0.0')).toBe(false)
  expect(cfg.isOutdated('1.0.0', null)).toBe(false)
})

export {}

it('offers online payment only while the server’s `payments` isn’t null', () => {
  cfg.adoptPublicConfig({ payments: { provider: 'cashfree', environment: 'sandbox' } })
  expect(cfg.useAppConfig.getState().onlinePayments).toBe(true)
  cfg.adoptPublicConfig({ payments: null })
  expect(cfg.useAppConfig.getState().onlinePayments).toBe(false)
  // An older server that doesn't say keeps the default (the server still refuses with 503).
  cfg.adoptPublicConfig({})
  expect(cfg.useAppConfig.getState().onlinePayments).toBe(true)
})
