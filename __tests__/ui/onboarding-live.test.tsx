/**
 * Live sign-in and registration without a backend: the auth service, GET/PATCH /patient/me and
 * the sync are mocked. Covers the server's rate-limit wording, a verified code whose account then
 * fails to load, a first profile save whose data load fails, and the appointments list's empty
 * states and live refresh.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react'
import ReactTestRenderer from 'react-test-renderer'

jest.doMock('../../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'http://127.0.0.1:9/api/v1', timeoutMs: 2000 },
  LIVE: true,
}))
jest.doMock('../../src/navigation/navigation', () => ({
  useNav: () => require('../../test-utils/harness').nav,
  devLaunch: { active: true },
  routes: { aliases: {}, tabRoots: new Set() },
  MAIN: 'main',
  resetAction: jest.fn(),
}))
jest.doMock('@react-navigation/native', () => ({ useNavigation: () => ({ setOptions: jest.fn() }), useIsFocused: () => true }))
jest.doMock('../../src/store/toast', () => ({ ...jest.requireActual('../../src/store/toast'), showToast: jest.fn() }))
const auth = { requestOtp: jest.fn(), verifyOtp: jest.fn() }
jest.doMock('../../src/services/live/auth', () => ({ liveAuthService: auth }))
const loadMe = jest.fn()
const saveProfile = jest.fn()
const loadConsentNotice = jest.fn()
jest.doMock('../../src/services/live/me', () => ({ ...jest.requireActual('../../src/services/live/me'), loadMe, saveProfile, loadConsentNotice }))
const syncAll = jest.fn()
const syncOne = jest.fn(async () => undefined)
jest.doMock('../../src/services/live/sync', () => ({ ...jest.requireActual('../../src/services/live/sync'), syncAll, syncOne }))

const { allPressables, cleanup, nav, press, pressable, render, resetNav, textOf, type } = require('../../test-utils/harness') as typeof import('../../test-utils/harness')
const { LoginScreen, OtpScreen, ProfileSetupScreen, clock } = require('../../src/screens/onboarding') as typeof import('../../src/screens/onboarding')
const { AppointmentListScreen } = require('../../src/screens/appointments') as typeof import('../../src/screens/appointments')
const { ServiceError } = require('../../src/services/errors') as typeof import('../../src/services/errors')
const { useSession } = require('../../src/store/session') as typeof import('../../src/store/session')
const { useProfile } = require('../../src/store/profile') as typeof import('../../src/store/profile')
const { useAppointments } = require('../../src/store/appointments') as typeof import('../../src/store/appointments')
const { showToast } = require('../../src/store/toast') as { showToast: jest.Mock }
const { liveAuthService: realAuth } = jest.requireActual('../../src/services/live/auth') as typeof import('../../src/services/live/auth')

const me = (profileCompleted: boolean) => ({ profileCompleted })

afterEach(cleanup)
beforeEach(() => {
  resetNav()
  ;[auth.requestOtp, auth.verifyOtp, loadMe, saveProfile, syncAll, syncOne, showToast].forEach((f) => f.mockReset())
  syncOne.mockResolvedValue(undefined)
  loadConsentNotice.mockReset().mockResolvedValue({ version: 'v7', title: 'Consent notice', intro: 'Please read', items: [{ data: 'Reports', purpose: 'your care' }], rights: ['Withdraw any time'] })
  useSession.getState().clear()
  useAppointments.getState().reset()
})

describe('rate limits keep the server’s words', () => {
  const realFetch = global.fetch
  afterEach(() => {
    global.fetch = realFetch
  })
  const answer = (status: number, json: unknown) => {
    global.fetch = jest.fn(async () => ({ status, json: async () => json })) as unknown as typeof fetch
  }

  it('shows how long to wait before another code', async () => {
    answer(429, { code: 429, message: 'Please wait 18 seconds before requesting another code.', data: null, errors: null })
    await expect(realAuth.requestOtp('9849042187')).rejects.toMatchObject({ code: 'rate_limited', message: 'Please wait 18 seconds before requesting another code.' })
  })

  it('falls back to a plain message when the server gave none', async () => {
    answer(429, { code: 429, data: null, errors: null })
    await expect(realAuth.requestOtp('9849042187')).rejects.toMatchObject({ message: 'Too many attempts. Please wait a moment and try again.' })
  })
})

describe('sign in', () => {
  it('goes back to the code screen for the same number while the resend wait runs', async () => {
    useSession.getState().setPendingMobile('9849042187')
    auth.requestOtp.mockRejectedValue(new ServiceError('rate_limited', 'Please wait 20 seconds before requesting another code.'))
    const r = await render(<LoginScreen />)
    await type(r.root, '10-digit mobile number', '9849042187')
    await press(r.root, 'Continue')
    expect(nav.navigate).toHaveBeenCalledWith('otp')
    expect(showToast).not.toHaveBeenCalled()
  })

  it('shows the server’s message for a different number', async () => {
    useSession.getState().setPendingMobile('9849042187')
    auth.requestOtp.mockRejectedValue(new ServiceError('rate_limited', 'Too many codes requested. Please try again later.'))
    const r = await render(<LoginScreen />)
    await type(r.root, '10-digit mobile number', '9000000001')
    await press(r.root, 'Continue')
    expect(nav.navigate).not.toHaveBeenCalled()
    expect(showToast).toHaveBeenCalledWith('Too many codes requested. Please try again later.', 'critical')
  })

  it('after a verified code, Verify retries loading the account instead of resending the used code', async () => {
    useSession.getState().setPendingMobile('9849042187')
    auth.verifyOtp.mockResolvedValue({ token: 'tok', mobile: '9849042187' })
    loadMe.mockRejectedValueOnce(new ServiceError('unavailable', 'Our servers are not responding.')).mockResolvedValueOnce(me(false))
    const r = await render(<OtpScreen />)
    await type(r.root, null, '123456')
    await press(r.root, 'Verify')
    expect(textOf(r.root)).toContain('Our servers are not responding.')
    expect(nav.resetTo).not.toHaveBeenCalled()
    await press(r.root, 'Verify')
    expect(auth.verifyOtp).toHaveBeenCalledTimes(1)
    expect(nav.resetTo).toHaveBeenCalledWith('profile-setup')
  })

  it('shows the server’s wrong-code message', async () => {
    useSession.getState().setPendingMobile('9849042187')
    auth.verifyOtp.mockRejectedValue(new ServiceError('invalid', 'Incorrect code. 4 attempts left.', 'code'))
    const r = await render(<OtpScreen />)
    await type(r.root, null, '111111')
    await press(r.root, 'Verify')
    expect(textOf(r.root)).toContain('Incorrect code. 4 attempts left.')
    expect(useSession.getState().token).toBeNull()
  })

  it('counts a long resend wait in minutes and seconds', () => {
    expect(clock(24)).toBe('00:24')
    expect(clock(120)).toBe('02:00')
    expect(clock(305)).toBe('05:05')
  })
})

describe('profile setup for a new account', () => {
  it('stays on the wizard when Home fails to load after the first save, and finishes on retry', async () => {
    useSession.getState().signIn('tok', '9849042187')
    useProfile.getState().setProfile({ ...useProfile.getState().profile, name: 'Asha Sharma', dob: '14 Mar 1991', gender: 'Female', mobileNetwork: 'Vi', state: 'Telangana', city: 'Warangal', area: 'Hanamkonda' })
    // The save marks the profile complete (as GET/PATCH /patient/me do).
    saveProfile.mockImplementation(async () => useSession.setState({ profileComplete: true }))
    syncAll.mockRejectedValueOnce(new ServiceError('unavailable', 'Our servers are not responding.')).mockResolvedValueOnce(undefined)
    const r = await render(<ProfileSetupScreen />)
    await press(r.root, 'Continue')
    await press(r.root, 'Skip for now')
    // The consent label is a fragment, which textOf can't read: the checkbox is the one with that label inside.
    const consent = allPressables(r.root).find((p) => p.findAll((n) => n.props.children?.props?.children?.toString().startsWith?.('I consent')).length)!
    await ReactTestRenderer.act(async () => consent.props.onPress())
    await press(r.root, 'Create my account')
    expect(showToast).toHaveBeenCalledWith('Our servers are not responding.', 'critical')
    // Still the registration (not the "Edit profile" page), so the retry is a first save again.
    expect(textOf(r.root)).toContain('Review and consent')
    expect(nav.resetTo).not.toHaveBeenCalled()
    await press(r.root, 'Create my account')
    expect(saveProfile).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Asha Sharma' }), 'v7', null)
    expect(nav.resetTo).toHaveBeenCalledWith('home', 'home')
  })

  it('can’t consent until the notice has loaded, and shows a server date-of-birth error on the field', async () => {
    useSession.getState().signIn('tok', '9849042187')
    useProfile.getState().setProfile({ ...useProfile.getState().profile, name: 'Asha Sharma', dob: '14 Mar 1991', gender: 'Female', mobileNetwork: 'Vi', state: 'Telangana', city: 'Warangal', area: 'Hanamkonda' })
    loadConsentNotice.mockRejectedValueOnce(new ServiceError('unavailable', 'Our servers are not responding.'))
    const r = await render(<ProfileSetupScreen />)
    await press(r.root, 'Continue')
    await press(r.root, 'Skip for now')
    const consentBox = () => allPressables(r.root).find((p) => p.findAll((n) => n.props.children?.props?.children?.toString().startsWith?.('I consent')).length)
    expect(textOf(r.root)).toContain('Couldn’t load the consent notice')
    expect(consentBox()).toBeUndefined()
    expect(pressable(r.root, 'Create my account').props.disabled).toBe(true)
    await press(r.root, 'Try again')
    expect(textOf(r.root)).toContain('Withdraw any time')
    await ReactTestRenderer.act(async () => consentBox()!.props.onPress())
    saveProfile.mockRejectedValueOnce(new ServiceError('invalid', 'Server says under 18', 'dob'))
    await press(r.root, 'Create my account')
    // Back on the first step, with the server's words under the date.
    expect(textOf(r.root)).toContain('Server says under 18')
  })

  it('a returning patient with a complete profile gets the edit page', async () => {
    useSession.setState({ token: 'tok', profileComplete: true })
    const r = await render(<ProfileSetupScreen />)
    expect(textOf(r.root)).toContain('Your profile')
    expect(() => pressable(r.root, 'Create my account')).toThrow()
  })
})

describe('appointments list', () => {
  const completed = { id: 'KDC-AP-1', bookingId: 'KDC-AP-1', doctorId: '', mode: 'video' as const, date: 'Mon, 6 Oct', dateIso: '2025-10-06', time: '10:00 AM', status: 'completed' as const, fee: 500, platformFee: 0, discount: 0, for: 'Asha', prescriptionPending: true }

  it('reloads from the server when it opens', async () => {
    await render(<AppointmentListScreen />)
    expect(syncOne).toHaveBeenCalledWith('appointments', 'prescriptions')
  })

  it('says what is empty: nothing booked, nothing upcoming, nothing completed', async () => {
    let r = await render(<AppointmentListScreen />)
    expect(textOf(r.root)).toContain('No appointments yet')
    await press(r.root, 'Completed')
    expect(textOf(r.root)).toContain('No completed consultations yet')

    useAppointments.setState({ items: [completed] })
    r = await render(<AppointmentListScreen />)
    expect(textOf(r.root)).toContain('No upcoming appointments')
    expect(textOf(r.root)).not.toContain('No appointments yet')
    // A completed visit is listed under Completed only, never under Upcoming.
    expect(textOf(r.root)).not.toContain('Past consultations')
    await press(r.root, 'Completed')
    expect(textOf(r.root)).toContain('Past consultations')
  })
})
