import React from 'react'
import { cleanup, render, resetNav, textOf, nav } from '../../test-utils/harness'

jest.doMock('../../src/services/config', () => ({
  ...jest.requireActual('../../src/services/config'),
  LIVE: true,
}))
// Every day: 7:00 open, 8:00 full.
jest.mock('../../src/services/live/diagnostics', () => ({
  ...jest.requireActual('../../src/services/live/diagnostics'),
  loadLabSlots: jest.fn(async () => [
    { time: '07:00', startsAt: '', endsAt: '', period: 'Morning', available: true },
    { time: '08:00', startsAt: '', endsAt: '', period: 'Morning', available: false },
  ]),
}))
jest.mock('../../src/navigation/navigation', () => ({
  ...jest.requireActual('../../src/navigation/navigation'),
  useNav: () => require('../../test-utils/harness').nav,
}))

const { DiagnosticTrackingScreen, DiagnosticConfirmScreen, DiagnosticSlotScreen } = require('../../src/screens/diagnostics') as typeof import('../../src/screens/diagnostics')
const { useOrders } = require('../../src/store/orders') as typeof import('../../src/store/orders')
const { toDiagnosticOrder } = require('../../src/services/live/diagnostics') as typeof import('../../src/services/live/diagnostics')
const { useDiagnosticsDraft } = require('../../src/store/diagnosticsDraft') as typeof import('../../src/store/diagnosticsDraft')
const { MOCK_TODAY, toIso } = require('../../src/domain/schedule') as typeof import('../../src/domain/schedule')
const { sortLabs } = require('../../src/domain/catalogue') as typeof import('../../src/domain/catalogue')
type ApiLabBooking = import('../../src/services/live/diagnostics').ApiLabBooking

afterEach(cleanup)
beforeEach(() => {
  resetNav()
  useOrders.setState({ diagnostics: [], lastDiagnosticId: null })
})

const booking = (patch: Partial<ApiLabBooking> = {}): ApiLabBooking => ({
  code: 'KDC-DX-10001',
  status: 'scheduled',
  stage: 'Booking confirmed',
  method: 'lab_visit',
  lab: { code: 'LAB1', name: 'City Lab', locality: 'Ameerpet' },
  slot: { date: '2026-12-10', window: '07:00–08:00', startsAt: '2026-12-10T01:30:00.000Z', endsAt: '2026-12-10T02:30:00.000Z' },
  address: null,
  people: [{ id: 1, memberId: 5, name: 'Asha', tests: [{ code: 'CBC', name: 'Complete Blood Count', price: '400.00' }], report: null }],
  bill: { subtotal: '400.00', visitDiscount: '50.00', memberSaving: '35.00', homeFee: '0.00', total: '315.00' },
  paymentType: 'online',
  paymentStatus: 'paid',
  paymentRequired: false,
  technician: null,
  collectionCode: null,
  canCancel: true,
  cancellation: null,
  createdAt: '2026-12-08T05:00:00.000Z',
  ...patch,
})

describe('what the patient sees of the person and the cash', () => {
  it('cash for a person added at the door shows beside the bill', async () => {
    const show = async (cashDueCollected: boolean, cashDueOutstanding?: string) => {
      const o = toDiagnosticOrder(booking({ bill: { ...booking().bill, cashDue: '250.00', cashDueCollected, cashDueOutstanding } }))
      useOrders.setState({ diagnostics: [o] })
      nav.params = { id: o.id }
      const text = textOf((await render(<DiagnosticTrackingScreen />)).root)
      await cleanup()
      return text
    }
    expect(await show(false)).toMatch(/Added at the visit\s+₹250\s+Pay the technician/)
    // Part of it was paid before another person was added.
    expect(await show(false, '100.00')).toMatch(/Pay the technician ₹100/)
    expect(await show(true)).toMatch(/Added at the visit\s+₹250\s+Paid at collection/)
  })

  it('a report keeps the name of the person tested; an older server sends none', () => {
    const { toReport } = require('../../src/services/live/reports') as typeof import('../../src/services/live/reports')
    const row = { code: 'R1', name: 'CBC', category: 'blood' as const, status: 'ready' as const, lab: 'City Lab', memberId: null, collectedAt: null, reportedAt: null, flagged: 0, params: 1, pages: 1 }
    expect(toReport({ ...row, person: 'Asha Rao' }).person).toBe('Asha Rao')
    expect(toReport(row).person).toBeUndefined()
  })
})

describe('toDiagnosticOrder', () => {
  it('keeps the server bill, payment state and refund', () => {
    const o = toDiagnosticOrder(booking({ status: 'cancelled', paymentStatus: 'refunded', cancellation: { reason: 'x', at: '2026-12-08T06:00:00.000Z', refundAmount: '315.00' } }))
    expect(o.bill).toEqual({ subtotal: 400, visitDiscount: 50, memberSaving: 35, homeFee: 0 })
    expect(o.amount).toBe(315)
    expect(o.paymentStatus).toBe('refunded')
    expect(o.refunded).toBe(315)
    expect(o.status).toBe('cancelled')
  })

  it('an unknown status stays on the first step; a lapsed payment hold is not "waiting for payment"', () => {
    expect(toDiagnosticOrder(booking({ status: 'some_new_status', stage: 'Something new' })).fixedStage).toBe(0)
    const lapsed = toDiagnosticOrder(booking({ status: 'pending_payment', stage: 'Waiting for payment', paymentStatus: 'unpaid', paymentRequired: false }))
    expect(lapsed.statusLabel).toBe('Payment not completed')
  })
})

describe('orders store', () => {
  it('reloading another booking does not replace the one just booked', () => {
    useOrders.setState({ lastDiagnosticId: 'KDC-DX-NEW' })
    useOrders.getState().upsertDiagnostic(toDiagnosticOrder(booking({ code: 'KDC-DX-OLD' })))
    expect(useOrders.getState().lastDiagnosticId).toBe('KDC-DX-NEW')
  })

  it('a list refresh keeps the step times a tracking screen loaded', () => {
    const tracked = { ...toDiagnosticOrder(booking()), stageTimes: ['8 Dec, 10:30 AM', '8 Dec, 11:00 AM'] }
    useOrders.setState({ diagnostics: [tracked] })
    useOrders.getState().setAll([], [toDiagnosticOrder(booking())])
    expect(useOrders.getState().diagnostics[0].stageTimes).toEqual(tracked.stageTimes)
  })
})

const track = async (patch: Partial<ApiLabBooking>) => {
  const order = toDiagnosticOrder(booking(patch))
  useOrders.setState({ diagnostics: [order] })
  nav.params = { id: order.id }
  return textOf((await render(<DiagnosticTrackingScreen />)).root)
}

describe('tracking', () => {
  it('an online booking whose payment never completed is not shown as paid', async () => {
    const text = await track({ status: 'pending_payment', stage: 'Waiting for payment', paymentStatus: 'unpaid', paymentRequired: false })
    expect(text).toContain('Not paid')
    expect(text).not.toContain('Paid online')
  })

  it('a cancelled, refunded booking says what was refunded', async () => {
    const text = await track({ status: 'cancelled', stage: 'Cancelled', paymentStatus: 'refunded', canCancel: false, cancellation: { refundAmount: '315.00' } })
    expect(text).toContain('Refunded')
    expect(text).toMatch(/315 refunded to the original payment method/)
  })

  it('no blank fasting warning for a test the catalogue has not loaded, and no "Check status" before a report exists', async () => {
    const text = await track({})
    expect(text).not.toContain('Fast for')
    expect(text).not.toContain('Check status')
  })

  it('a booking with several reports opens the reports list', async () => {
    const people = [1, 2].map((id) => ({ id, memberId: id, name: `P${id}`, tests: [{ code: 'CBC', name: 'CBC', price: 400 }], report: { code: `KDC-LR-${id}`, status: 'ready' } }))
    const text = await track({ status: 'report_ready', stage: 'Report ready', people })
    expect(text).toContain('View reports')
  })
})

it('confirmation shows the server bill line by line', async () => {
  const order = toDiagnosticOrder(booking())
  useOrders.setState({ diagnostics: [order], lastDiagnosticId: order.id })
  const text = textOf((await render(<DiagnosticConfirmScreen />)).root)
  expect(text).toContain('Lab visit discount')
  expect(text).toContain('KDC+ Plus')
  expect(text).toMatch(/Amount paid\s*₹315/)
})

it('"Fastest report" sorts live labs by their report time', () => {
  const lab = (id: string, reportHours: number) => ({ id, name: id, rating: 0, reviews: 0, distanceKm: 0, price: 0, homeCollection: true, nabl: true, slots: 0, photo: '', locality: '', reportHours })
  expect(sortLabs([lab('slow', 24), lab('fast', 6)], 'Fastest report').map((l) => l.id)).toEqual(['fast', 'slow'])
})

describe('slot screen', () => {
  const proceed = (root: import('react-test-renderer').ReactTestInstance) =>
    root.findAll((n) => typeof n.props.onClick === 'function' && n.props.disabled !== undefined && /Proceed to payment|Add a collection address/.test(textOf(n))).pop()!

  it('a saved date that has passed moves to tomorrow and drops its time', async () => {
    useDiagnosticsDraft.setState({ testId: 'CBC', labId: 'LAB1', method: 'Lab Visit', date: { year: 2020, month: 0, day: 1 }, time: '7:00 AM' })
    await render(<DiagnosticSlotScreen />)
    const d = new Date(Date.UTC(MOCK_TODAY.year, MOCK_TODAY.month, MOCK_TODAY.day + 1))
    expect(toIso(useDiagnosticsDraft.getState().date)).toBe(d.toISOString().slice(0, 10))
    expect(useDiagnosticsDraft.getState().time).toBeNull()
  })

  it('a chosen window that is no longer open cannot be paid for', async () => {
    const tomorrow = new Date(Date.UTC(MOCK_TODAY.year, MOCK_TODAY.month, MOCK_TODAY.day + 1))
    const date = { year: tomorrow.getUTCFullYear(), month: tomorrow.getUTCMonth(), day: tomorrow.getUTCDate() }
    useDiagnosticsDraft.setState({ testId: 'CBC', labId: 'LAB1', method: 'Lab Visit', date, time: '8:00 AM' })
    let r = await render(<DiagnosticSlotScreen />)
    expect(proceed(r.root).props.disabled).toBe(true)
    await cleanup()
    useDiagnosticsDraft.setState({ time: '7:00 AM' })
    r = await render(<DiagnosticSlotScreen />)
    expect(proceed(r.root).props.disabled).toBe(false)
  })
})
