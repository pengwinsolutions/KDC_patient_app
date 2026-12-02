/**
 * Live checkout extras: "Pay now" for an order or booking the server is still holding (one
 * Idempotency-Key per purchase, a lapsed hold says so), the family member a test or medicine order
 * is for, and cash only while the admin allows it.
 * The http layer and Cashfree are mocked: no backend is needed.
 */
jest.doMock('../../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'http://127.0.0.1:9/api/v1', timeoutMs: 2000 },
  LIVE: true,
}))
const post = jest.fn()
jest.doMock('../../src/services/live/http', () => {
  const actual = jest.requireActual('../../src/services/live/http')
  return { ...actual, api: { ...actual.api, post, get: jest.fn(async () => ({})) } }
})
const payFor = jest.fn()
jest.doMock('../../src/services/live/checkout', () => ({ payFor, paidLater: jest.fn(async () => null) }))
const syncOne = jest.fn(async () => undefined)
jest.doMock('../../src/services/live/sync', () => ({ syncOne, registerDomain: jest.fn(), syncAll: jest.fn(), clearAll: jest.fn() }))

const { ServiceError } = require('../../src/services/errors') as typeof import('../../src/services/errors')
const payment = require('../../src/services/live/flows-payment') as typeof import('../../src/services/live/flows-payment')
const flows = require('../../src/services/live/flows-commerce') as typeof import('../../src/services/live/flows-commerce')
const { useAddresses } = require('../../src/store/addresses') as typeof import('../../src/store/addresses')
const { usePayments, CASH_ON_DELIVERY, PAY_ONLINE } = require('../../src/store/payments') as typeof import('../../src/store/payments')
const { useAppConfig, DEFAULT_APP_CONFIG } = require('../../src/store/appConfig') as typeof import('../../src/store/appConfig')
const { holdLeft } = require('../../src/components/ui/PayNowCard') as typeof import('../../src/components/ui/PayNowCard')

const bill = { base: 120, platformFee: 0, discount: 0, total: 120 }
const order = { kind: 'pharmacy' as const, amount: 120, title: 'Medicine order', subtitle: '', lines: [{ medicineId: 'MED-1', qty: 1 }], address: '', slot: 'Tomorrow, 9–12 PM', bill, itemCount: 1 }
const lab = { kind: 'diagnostic' as const, amount: 350, title: 'CBC', subtitle: '', testId: 'T-1', labId: 'L-1', method: 'Lab Visit' as const, date: { year: 2026, month: 10, day: 27 }, time: '7:00 AM', address: '', bill, testName: 'CBC' }

beforeEach(() => {
  post.mockReset()
  payFor.mockReset()
  syncOne.mockClear()
  useAppConfig.setState({ ...DEFAULT_APP_CONFIG })
  useAddresses.setState({ items: [{ id: '11', label: 'Home', line: 'Flat 402', area: 'Banjara Hills – 500034', phone: '+91 70001 00002', isDefault: true }], selectedId: '11' })
})

describe('Pay now for a held purchase', () => {
  it('pays the same purchase with one key across retries, then reloads it', async () => {
    payFor.mockResolvedValueOnce({ status: 'cancelled' }).mockResolvedValueOnce({ status: 'paid' })
    expect(await payment.payPending('KDC-PH-1', ['orders'])).toMatchObject({ ok: false, cancelled: true })
    expect(await payment.payPending('KDC-PH-1', ['orders'])).toEqual({ ok: true })
    expect(payFor.mock.calls[0][0]).toBe('KDC-PH-1')
    expect(payFor.mock.calls[1][1]).toBe(payFor.mock.calls[0][1])
    expect(syncOne).toHaveBeenCalledWith('orders', 'payments')
    // Paid: a later purchase with the same code (never in practice) would get a fresh key.
    payFor.mockResolvedValueOnce({ status: 'paid' })
    await payment.payPending('KDC-PH-1', ['orders'])
    expect(payFor.mock.calls[2][1]).not.toBe(payFor.mock.calls[0][1])
  })

  it('says when the hold lapsed (409) and reloads', async () => {
    payFor.mockRejectedValueOnce(new ServiceError('conflict', 'This order was not paid in time.'))
    expect(await payment.payPending('KDC-DX-2', ['orders', 'reports'])).toEqual({ ok: false, reason: 'This order was not paid in time.', lapsed: true })
    expect(syncOne).toHaveBeenCalledWith('orders', 'reports', 'payments')
  })

  it('counts the hold down, and stops at expiry', () => {
    const now = Date.parse('2026-11-26T10:00:00Z')
    expect(holdLeft('2026-11-26T10:04:05Z', now)).toBe('4:05')
    expect(holdLeft('2026-11-26T09:59:59Z', now)).toBeNull()
    expect(holdLeft(null, now)).toBeNull()
  })
})

describe('who the purchase is for', () => {
  it('sends the family member on a medicine order and a lab booking, and nothing for the account holder', async () => {
    post.mockRejectedValue(new ServiceError('unavailable', 'offline'))
    await expect(flows.holdPharmacy({ ...order, memberId: '42' }, true)).rejects.toThrow()
    expect(post.mock.calls.at(-1)[1]).toMatchObject({ memberId: 42 })
    await expect(flows.holdDiagnostic({ ...lab, memberId: '43' }, true)).rejects.toThrow()
    expect(post.mock.calls.at(-1)[1]).toMatchObject({ memberIds: [43] })
    await expect(flows.holdPharmacy(order, true)).rejects.toThrow()
    expect(post.mock.calls.at(-1)[1]).not.toHaveProperty('memberId')
    await expect(flows.holdDiagnostic(lab, true)).rejects.toThrow()
    expect(post.mock.calls.at(-1)[1]).not.toHaveProperty('memberIds')
  })

  it('treats another member as another purchase (its own hold)', () => {
    expect(payment.purchaseKey({ ...lab, memberId: '43' }, true)).not.toBe(payment.purchaseKey(lab, true))
    expect(payment.purchaseKey({ ...order, memberId: '42' }, true)).not.toBe(payment.purchaseKey(order, true))
  })
})

describe('cash only while the admin allows it', () => {
  it('pays online when cash is switched off, even with cash chosen earlier', () => {
    usePayments.setState({ selectedMethodId: CASH_ON_DELIVERY.id })
    expect(payment.paysOnline()).toBe(false)
    useAppConfig.setState({ features: { 'payments.cash': false } })
    expect(payment.paysOnline()).toBe(true)
    usePayments.setState({ selectedMethodId: PAY_ONLINE.id })
    expect(payment.paysOnline()).toBe(true)
  })
})

export {}
