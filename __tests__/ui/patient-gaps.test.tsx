/**
 * Live gaps from the audit: Get directions opens maps, an unpaid hold can't be joined, the
 * appointment screen never shows a placeholder booking, the deletion code's length and resend wait
 * come from the server, and a cancelled prescription says so. The http layer is mocked.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react'
import { Linking } from 'react-native'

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
jest.doMock('@react-navigation/native', () => ({ useNavigation: () => ({ setOptions: jest.fn() }) }))
const showToast = jest.fn()
jest.doMock('../../src/store/toast', () => ({ ...jest.requireActual('../../src/store/toast'), showToast }))
const post = jest.fn()
const get = jest.fn(() => new Promise(() => undefined))
jest.doMock('../../src/services/live/http', () => {
  const actual = jest.requireActual('../../src/services/live/http')
  return { ...actual, api: { ...actual.api, post, get } }
})

const { cleanup, nav, press, render, resetNav, textOf } = require('../../test-utils/harness') as typeof import('../../test-utils/harness')
const { openDirections, mapsUrl } = require('../../src/flows/directions') as typeof import('../../src/flows/directions')
const { AppointmentDetailScreen } = require('../../src/screens/appointments') as typeof import('../../src/screens/appointments')
const { DeleteAccountSheet, deletionCodeLength } = require('../../src/screens/profile') as typeof import('../../src/screens/profile')
const { useAppointments } = require('../../src/store/appointments') as typeof import('../../src/store/appointments')
const { toSummary, toDoc } = require('../../src/services/live/prescriptions') as typeof import('../../src/services/live/prescriptions')
const { reorderSummary } = require('../../src/flows/prescriptions') as typeof import('../../src/flows/prescriptions')

beforeEach(() => {
  resetNav()
  showToast.mockReset()
  post.mockReset()
})
afterEach(async () => {
  jest.restoreAllMocks()
  await cleanup()
})

describe('Get directions', () => {
  it('opens a Google Maps search for the clinic', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined)
    await expect(openDirections('Apollo Clinic, Road No. 1 & 2, Banjara Hills')).resolves.toBe(true)
    expect(open).toHaveBeenCalledWith('https://www.google.com/maps/search/?api=1&query=Apollo%20Clinic%2C%20Road%20No.%201%20%26%202%2C%20Banjara%20Hills')
    expect(mapsUrl(' x ')).toBe('https://www.google.com/maps/search/?api=1&query=x')
  })

  it('says so when maps can’t open, or there is no address', async () => {
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no handler'))
    await expect(openDirections('Clinic')).resolves.toBe(false)
    expect(showToast).toHaveBeenCalledWith('Couldn’t open maps', 'critical', 'Clinic')
    await expect(openDirections(undefined)).resolves.toBe(false)
  })
})

describe('appointment detail', () => {
  const hold = { id: 'KDC-AP-1', bookingId: 'KDC-AP-1', doctorId: 'KDC-DR-1', mode: 'video' as const, date: '9 Dec 2099', dateIso: '2099-12-09', time: '10:00 AM', status: 'confirmed' as const, fee: 500, platformFee: 0, discount: 0, for: 'Self' }

  it('offers no waiting room for an unpaid hold', async () => {
    useAppointments.setState({ items: [{ ...hold, paymentRequired: true }], complete: jest.fn(async () => undefined) })
    nav.params = { id: hold.id }
    const r = await render(<AppointmentDetailScreen />)
    expect(textOf(r.root)).not.toContain('Join Waiting Room')
  })

  it('offers it once paid', async () => {
    useAppointments.setState({ items: [hold], complete: jest.fn(async () => undefined) })
    nav.params = { id: hold.id }
    const r = await render(<AppointmentDetailScreen />)
    expect(textOf(r.root)).toContain('Join Waiting Room')
  })

  it('shows an error with Try again, not a placeholder booking, when it fails to load', async () => {
    const complete = jest.fn(async () => Promise.reject(new Error('down')))
    useAppointments.setState({ items: [], complete })
    nav.params = { id: 'KDC-AP-404' }
    const r = await render(<AppointmentDetailScreen />)
    const text = textOf(r.root)
    expect(text).toContain('We couldn’t load this')
    expect(text).not.toContain('Join Waiting Room')
    expect(text).not.toContain('Download invoice')
    await press(r.root, 'Try again')
    expect(complete).toHaveBeenCalledTimes(2)
  })
})

describe('appointment detail: how it ended, and a late doctor', () => {
  const past = { id: 'KDC-AP-9', bookingId: 'KDC-AP-9', doctorId: 'KDC-DR-1', mode: 'video' as const, date: '9 Dec 2025', dateIso: '2025-12-09', time: '10:00 AM', status: 'cancelled' as const, fee: 500, platformFee: 0, discount: 0, for: 'Self', durationMin: 20 }
  const show = async (a: Record<string, unknown>) => {
    useAppointments.setState({ items: [{ ...past, ...a }] as never, complete: jest.fn(async () => undefined) })
    nav.params = { id: past.id }
    return textOf((await render(<AppointmentDetailScreen />)).root)
  }

  it('a missed visit says missed and why there is no refund', async () => {
    const text = await show({ missed: true, paymentStatus: 'paid', reason: 'Marked as not attended' })
    expect(text).toContain('Missed consultation')
    expect(text).not.toContain('Appointment cancelled')
    expect(text).toContain('Missed consultations aren’t refunded. Contact support if something went wrong.')
    expect(text).toContain('20 minutes')
  })

  it('a cancelled one says who, why and when', async () => {
    const text = await show({ reason: 'Cancelled by the doctor', cancelledOn: '8 Dec 2025, 4:00 PM', paymentStatus: 'refunded' })
    expect(text).toContain('Cancelled by the doctor')
    expect(text).toContain('Cancelled on 8 Dec 2025, 4:00 PM.')
    expect(text).not.toContain('aren’t refunded')
  })

  it('the automatic refund is counted from the announced delay', async () => {
    expect(await show({ status: 'confirmed', dateIso: '2099-12-09', doctorLate: true, lateMinutes: 30 })).toContain('within 45 minutes of the start')
  })
})

describe('booking type', () => {
  it('moves off a type the doctor doesn’t offer', async () => {
    const { ConsultTypeScreen } = require('../../src/screens/booking') as typeof import('../../src/screens/booking')
    const { useBooking } = require('../../src/store/booking') as typeof import('../../src/store/booking')
    const { mergeCatalog, NO_DOCTOR } = require('../../src/store/catalog') as typeof import('../../src/store/catalog')
    mergeCatalog('doctors', [{ ...NO_DOCTOR, id: 'KDC-DR-V', name: 'Dr. V', modes: ['video'] }])
    useBooking.setState({ doctorId: 'KDC-DR-V', mode: 'clinic' })
    const r = await render(<ConsultTypeScreen />)
    expect(useBooking.getState().mode).toBe('video')
    await press(r.root, 'Continue')
    expect(nav.navigate).toHaveBeenCalledWith('select-date')
  })
})

describe('help before signing in', () => {
  it('offers the support call, not tickets, the assistant or chat', async () => {
    const { HelpScreen } = require('../../src/screens/profile') as typeof import('../../src/screens/profile')
    const { useSession } = require('../../src/store/session') as typeof import('../../src/store/session')
    useSession.setState({ token: null })
    const out = textOf((await render(<HelpScreen />)).root)
    expect(out).toContain('Call support')
    for (const t of ['My tickets', 'Ask KDC+ Assistant', 'Chat support']) expect(out).not.toContain(t)
    await cleanup()
    useSession.setState({ token: 't' })
    const signedIn = textOf((await render(<HelpScreen />)).root)
    for (const t of ['My tickets', 'Ask KDC+ Assistant', 'Chat support']) expect(signedIn).toContain(t)
    useSession.setState({ token: null })
  })
})

describe('KDC+ Plus', () => {
  const { MembershipManageScreen, MembershipScreen, MembershipCheckoutScreen } = require('../../src/screens/membership') as typeof import('../../src/screens/membership')
  const { useMembership } = require('../../src/store/membership') as typeof import('../../src/store/membership')
  const { toRecord } = require('../../src/services/live/membership') as typeof import('../../src/services/live/membership')
  const plan = { id: 'annual', name: '12 months', price: 1500, months: 12, discount: 25, gst: 270, total: 1770 }
  const held = { status: 'active' as const, code: 'M1', plan: { code: 'old', name: 'Founders', months: 24 }, total: 2950, renewsAt: '2099-01-10T05:00:00Z', daysLeft: 300 }
  const both = { pickedPlanId: 'annual', plans: [plan] }
  afterEach(() => useMembership.getState().reset())

  it('shows the plan and amount as bought, not today’s price', async () => {
    useMembership.setState({ ...both, ...toRecord(held) })
    const text = textOf((await render(<MembershipManageScreen />)).root)
    expect(text).toContain('₹2,950')
    expect(text).toContain('Founders')
    expect(text).toContain('See plans')
  })

  it('an active member can’t start a payment the server refuses', async () => {
    useMembership.setState({ ...both, ...toRecord(held) })
    const r = await render(<MembershipScreen />)
    expect(textOf(r.root)).toContain('You already have KDC+ Plus. A new plan can be bought once it ends on 10 Jan 2099.')
    await expect(press(r.root, 'Continue')).rejects.toThrow(/No pressable/)
    const co = await render(<MembershipCheckoutScreen />)
    expect(textOf(co.root)).toContain('You already have KDC+ Plus.')
  })

  it('an ended subscription opened from a notification says it ended', async () => {
    useMembership.setState({ ...both, ...toRecord({ ...held, status: 'expired' }) })
    const text = textOf((await render(<MembershipManageScreen />)).root)
    expect(text).toContain('Your subscription has ended')
    expect(text).not.toContain('End subscription now')
  })
})

describe('appointment detail: free bookings', () => {
  const free = { id: 'KDC-AP-2', bookingId: 'KDC-AP-2', doctorId: 'KDC-DR-1', mode: 'video' as const, date: '9 Dec 2099', dateIso: '2099-12-09', time: '10:00 AM', status: 'confirmed' as const, fee: 500, platformFee: 0, discount: 500, for: 'Self', paymentStatus: 'waived', canCancel: true }

  it('a KDC+ Plus member’s free consultation is not called a follow-up, and has no late fee to warn about', async () => {
    useAppointments.setState({ items: [free], complete: jest.fn(async () => undefined) })
    nav.params = { id: free.id }
    const text = textOf((await render(<AppointmentDetailScreen />)).root)
    expect(text).toContain('Free with KDC+ Plus')
    expect(text).not.toContain('Free follow-up')
    expect(text).not.toContain('Free cancellation until')
  })

  it('a free follow-up is still one', async () => {
    useAppointments.setState({ items: [{ ...free, fee: 0, discount: 0 }], complete: jest.fn(async () => undefined) })
    nav.params = { id: free.id }
    expect(textOf((await render(<AppointmentDetailScreen />)).root)).toContain('Free follow-up')
  })
})

describe('after cancelling', () => {
  it('Book again opens the cancelled appointment’s doctor, not the last one browsed', async () => {
    const { CancelledScreen } = require('../../src/screens/states') as typeof import('../../src/screens/states')
    const { useBooking } = require('../../src/store/booking') as typeof import('../../src/store/booking')
    useBooking.setState({ doctorId: 'KDC-DR-OTHER' })
    useAppointments.setState({ items: [{ id: 'KDC-AP-3', bookingId: 'KDC-AP-3', doctorId: 'KDC-DR-1', mode: 'video', date: '9 Dec 2099', dateIso: '2099-12-09', time: '10:00 AM', status: 'cancelled', fee: 500, platformFee: 0, discount: 0, for: 'Self' }], lastCancelledId: 'KDC-AP-3' })
    const r = await render(<CancelledScreen />)
    await press(r.root, 'Book again')
    expect(useBooking.getState().doctorId).toBe('KDC-DR-1')
    expect(nav.navigate).toHaveBeenCalledWith('doctor-profile', { tab: 'doctors' })
  })
})

describe('booking for a removed family member', () => {
  it('goes back to the account holder once the member is gone', () => {
    const { useBooking } = require('../../src/store/booking') as typeof import('../../src/store/booking')
    const { useFamily } = require('../../src/store/family') as typeof import('../../src/store/family')
    const self = { id: '1', name: 'Self', relation: 'Self', age: 30, dob: '', gender: 'Male', blood: '', primary: true, records: 0 }
    useBooking.setState({ patientId: '7' })
    useFamily.getState().setAll([self, { ...self, id: '7', name: 'Kid', relation: 'Son', primary: undefined }])
    expect(useBooking.getState().patientId).toBe('7')
    useFamily.getState().setAll([self])
    expect(useBooking.getState().patientId).toBe('')
  })
})

describe('lab booking tracking opened from a notification', () => {
  it('shows loading, then an error with Try again, never a blank booking', async () => {
    const { DiagnosticTrackingScreen } = require('../../src/screens/diagnostics') as typeof import('../../src/screens/diagnostics')
    const { useOrders } = require('../../src/store/orders') as typeof import('../../src/store/orders')
    useOrders.setState({ diagnostics: [] })
    nav.params = { id: 'KDC-DX-404' }
    const r = await render(<DiagnosticTrackingScreen />)
    expect(r.root.findAll((n) => n.props.testID === 'lab-booking-loading').length).toBeGreaterThan(0)
    expect(textOf(r.root)).not.toContain('Collection on')
    get.mockImplementation(() => Promise.reject(new Error('down')))
    const again = await render(<DiagnosticTrackingScreen />)
    expect(textOf(again.root)).toContain('We couldn’t load this')
    get.mockImplementation(() => new Promise(() => undefined))
  })
})

describe('account deletion code', () => {
  it('uses the server’s code length and resend wait', async () => {
    expect(deletionCodeLength({ codeLength: 4 })).toBe(4)
    expect(deletionCodeLength(null)).toBe(6)
    const r = await render(<DeleteAccountSheet visible mobile="+91 •••• 1234" sent={{ codeLength: 4, resendAfterSeconds: 45 }} onClose={jest.fn()} onDeleted={jest.fn()} />)
    const text = textOf(r.root)
    expect(text).toContain('Enter the 4-digit code')
    expect(text).toContain('0:45')
    await press(r.root, 'Resend code')
    expect(post).not.toHaveBeenCalled()
  })

  it('resends when the wait is over', async () => {
    post.mockResolvedValue({ codeLength: 6, resendAfterSeconds: 60 })
    const r = await render(<DeleteAccountSheet visible mobile="+91 •••• 1234" sent={{ codeLength: 6, resendAfterSeconds: 0 }} onClose={jest.fn()} onDeleted={jest.fn()} />)
    await press(r.root, 'Resend code')
    expect(post).toHaveBeenCalledWith('patient/me/delete/code', {})
    expect(textOf(r.root)).toContain('1:00')
  })
})

describe('cancelled prescriptions', () => {
  const view = {
    code: 'KDC-RX-1', status: 'cancelled', active: false, appointmentCode: 'KDC-AP-1', mode: 'video',
    doctor: { code: 'KDC-DR-1', name: 'Dr. A', qualification: null, specialty: 'GP', regNo: null, council: null, clinic: null },
    patient: { memberId: 1, name: 'Ravi', age: 30, gender: 'male' }, vitals: null, diagnosis: [], items: [], advice: [], investigations: [],
    followUp: { required: false, date: null, mode: null, note: null }, issuedAt: '2026-10-01T05:00:00Z', validUntil: null, cancelReason: 'Wrong dose',
  }

  it('are listed as cancelled, with the reason, not completed', () => {
    expect(toSummary(view).status).toBe('cancelled')
    expect(toDoc(view)).toMatchObject({ cancelled: true, cancelReason: 'Wrong dose', active: false })
    expect(toSummary({ ...view, status: 'issued', active: false }).status).toBe('completed')
  })

  it('reorder says it was cancelled, not expired', () => {
    const said = reorderSummary({ added: [], notFound: [], unavailable: [], expired: true, cancelled: true }, 2)
    expect(said.body).toContain('cancelled')
    expect(said.body).not.toContain('expired')
  })
})
