/**
 * Live fixes from the audit: lab prices as the server charges them, one checkout per double tap,
 * releasing an earlier unpaid hold when the purchase changes, reusing the patient's own hold after
 * a lost reply, unpaid appointment holds in the list, paging every list, Help from the server's
 * FAQs, "today" moving on at midnight, keeping tracking detail on a list sync, and refused
 * purchases told apart from failed payments. The http layer and Cashfree are mocked.
 */
export {}

jest.doMock('../../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'http://127.0.0.1:9/api/v1', timeoutMs: 2000 },
  LIVE: true,
}))
const post = jest.fn()
const get = jest.fn()
const pub = jest.fn()
const del = jest.fn()
jest.doMock('../../src/services/live/http', () => {
  const actual = jest.requireActual('../../src/services/live/http')
  return { ...actual, api: { ...actual.api, post, get, pub, del } }
})
const paidLater = jest.fn(async () => null as 'paid' | 'refunded' | null)
const payFor = jest.fn(async () => ({ status: 'cancelled' }) as { status: string })
jest.doMock('../../src/services/live/checkout', () => ({ payFor, paidLater, REFUNDED: 'Refunded.' }))

const { ServiceError } = require('../../src/services/errors') as typeof import('../../src/services/errors')
const { labBookingPrice } = require('../../src/domain/labPrice') as typeof import('../../src/domain/labPrice')
const { careRules, applyCareRules, daysAhead } = require('../../src/services/live/doctors') as typeof import('../../src/services/live/doctors')
const payment = require('../../src/services/live/flows-payment') as typeof import('../../src/services/live/flows-payment')
const { allRows } = require('../../src/services/live/http') as typeof import('../../src/services/live/http')
const { listAppointments, findOwnHold } = require('../../src/services/live/appointments') as typeof import('../../src/services/live/appointments')
const { searchHelp } = require('../../src/services/live/help') as typeof import('../../src/services/live/help')
const { MOCK_TODAY, refreshToday } = require('../../src/domain/schedule') as typeof import('../../src/domain/schedule')
const { keepTracking } = require('../../src/store/orders') as typeof import('../../src/store/orders')
const { allowPush } = require('../../src/navigation/navigation') as typeof import('../../src/navigation/navigation')
const { useCheckout, runPayment } = require('../../src/flows/payment') as typeof import('../../src/flows/payment')
const { useAddresses } = require('../../src/store/addresses') as typeof import('../../src/store/addresses')

const labTest = { id: 'KDC-LT-1', price: 400 } as never
const lab = (testPrices?: Record<string, number>) => ({ id: 'KDC-LB-1', price: 999, testPrices }) as never

beforeEach(() => {
  ;[post, get, pub, del, paidLater, payFor].forEach((f) => f.mockReset())
  paidLater.mockResolvedValue(null)
  payFor.mockResolvedValue({ status: 'cancelled' })
  payment.resetHoldKeys()
  applyCareRules({ labVisitDiscount: 50, homeCollectionFee: 0 })
  useAddresses.setState({ items: [{ id: '11', label: 'Home', line: 'Flat 402', area: 'Banjara Hills – 500034', phone: '+91 70001 00002', isDefault: true }], selectedId: '11' })
})

describe('lab booking price (live)', () => {
  it('uses the lab’s own price, not the demo formula', () => {
    expect(labBookingPrice(labTest, lab({ 'KDC-LT-1': 4190 }), 'Home Collection')).toEqual({ base: 4190, homeFee: 0 })
  })
  it('takes the server’s lab-visit discount (never below zero) and adds its home-collection fee', () => {
    applyCareRules({ labVisitDiscount: 80, homeCollectionFee: 60 })
    expect(careRules.labVisitDiscount).toBe(80)
    expect(labBookingPrice(labTest, lab({ 'KDC-LT-1': 500 }), 'Lab Visit')).toEqual({ base: 420, homeFee: 0 })
    expect(labBookingPrice(labTest, lab({ 'KDC-LT-1': 50 }), 'Lab Visit')).toEqual({ base: 0, homeFee: 0 })
    expect(labBookingPrice(labTest, lab({ 'KDC-LT-1': 500 }), 'Home Collection')).toEqual({ base: 500, homeFee: 60 })
  })
})

describe('double taps', () => {
  it('a second push of the same screen within 800 ms is ignored', () => {
    expect(allowPush('st-payment-processing', 1_000)).toBe(true)
    expect(allowPush('st-payment-processing', 1_500)).toBe(false)
    expect(allowPush('st-payment-processing', 2_400)).toBe(true)
    expect(allowPush('cart', 2_500)).toBe(true)
  })
  it('two runs of the same payment share one checkout', async () => {
    get.mockResolvedValue({})
    post.mockImplementation(async (path: string) => (path === 'patient/membership' ? { code: 'KDC-MB-1', total: 2950 } : {}))
    useCheckout.getState().start({ kind: 'membership', amount: 2950, title: 'KDC+ Plus', subtitle: '', planId: 'annual', planName: '12 months' } as never)
    const [a, b] = await Promise.all([runPayment(), runPayment()])
    expect(a).toBe(b)
    expect(payFor).toHaveBeenCalledTimes(1)
  })
})

describe('changing the purchase after a failed payment', () => {
  const order = (slot: string) => ({ kind: 'pharmacy', amount: 300, title: '', subtitle: '', lines: [{ medicineId: 'KDC-MD-1', qty: 1 }], address: 'Home', slot, bill: {}, itemCount: 1 }) as never
  it('cancels the earlier unpaid order before holding a new one', async () => {
    const keep = jest.fn()
    const first = { key: payment.purchaseKey(order('a'), true), hold: { purposeCode: 'KDC-PH-OLD', amount: 300, online: true, screen: 'x', sync: [] }, idempotencyKey: 'k1' }
    post.mockImplementation(async (path: string) => (path.includes('/cancel') ? {} : { code: 'KDC-PH-NEW', bill: { total: 300 }, paymentRequired: true }))
    await payment.runLivePayment(order('b'), first, keep)
    expect(post.mock.calls[0][0]).toBe('patient/pharmacy/orders/KDC-PH-OLD/cancel')
    expect(keep).toHaveBeenCalledWith(null)
  })
  it('leaves it alone when it was paid meanwhile', async () => {
    paidLater.mockResolvedValueOnce('paid')
    await payment.releaseHold({ key: payment.purchaseKey(order('a'), true), hold: { purposeCode: 'KDC-PH-OLD', amount: 300, online: true, screen: 'x', sync: [] }, idempotencyKey: 'k1' })
    expect(post).not.toHaveBeenCalled()
  })
  it('a purchase the server refuses is “not placed”, not a failed payment', async () => {
    post.mockRejectedValueOnce(new ServiceError('invalid', 'Dolo 650 is out of stock.'))
    expect(await payment.runLivePayment(order('a'), null, jest.fn())).toMatchObject({ ok: false, notPlaced: true, reason: 'Dolo 650 is out of stock.' })
  })
  it('a late refund is reported instead of waiting forever', async () => {
    paidLater.mockResolvedValueOnce('refunded')
    const keep = jest.fn()
    expect(await payment.confirmIfPaid({ key: 'k', hold: { purposeCode: 'P', amount: 1, online: true, screen: 'x', sync: [] }, idempotencyKey: 'i' }, keep)).toMatchObject({ ok: false, refunded: true })
    expect(keep).toHaveBeenCalledWith(null)
  })
})

const view = (over: Record<string, unknown>) => ({
  code: 'KDC-AP-1', status: 'confirmed', mode: 'video', date: '2030-01-10', time: '10:30:00', endTime: '10:45', startsAt: '2030-01-10T05:00:00Z', endsAt: '2030-01-10T05:15:00Z',
  durationMin: 15, isFollowUp: false, reason: null, lateMinutes: null, prescriptionCode: null, cancellation: null,
  doctor: { code: 'KDC-DR-1', name: 'Dr. A', specialty: null, photoUrl: null, clinic: null }, member: { id: 7, name: 'Asha', relation: 'self' },
  bill: { fee: 500, platformFee: 49, memberDiscount: 0, discountLabel: null, total: 549 }, paymentStatus: 'paid', paidVia: null, holdExpiresAt: null, paymentRequired: false,
  feedback: null, canCancel: true, canReschedule: true, canGiveFeedback: false, ...over,
})

describe('unpaid appointment holds', () => {
  it('are listed with Pay now; lapsed ones are left out', async () => {
    get.mockImplementation(async (path: string) =>
      path.includes('scope=upcoming')
        ? { rows: [view({ code: 'H1', status: 'pending_payment', paymentRequired: true, holdExpiresAt: new Date(Date.now() + 60_000).toISOString() }), view({ code: 'H2', status: 'pending_payment', paymentRequired: true, holdExpiresAt: new Date(Date.now() - 60_000).toISOString() })] }
        : { rows: [] },
    )
    const list = await listAppointments()
    expect(list.map((a) => a.id)).toEqual(['H1'])
    expect(list[0]).toMatchObject({ paymentRequired: true })
  })
  it('a hold the server cancelled unpaid is left out; a missed visit and the booked length are kept', async () => {
    get.mockImplementation(async (path: string) =>
      path.includes('scope=cancelled')
        ? { rows: [view({ code: 'H3', status: 'cancelled', paymentStatus: 'unpaid' }), view({ code: 'C1', status: 'cancelled', paymentStatus: 'refunded' }), view({ code: 'N1', status: 'no_show', durationMin: 20 })] }
        : { rows: [] },
    )
    const list = await listAppointments()
    expect(list.map((a) => a.id)).toEqual(['C1', 'N1'])
    expect(list[0].missed).toBeUndefined()
    expect(list[1]).toMatchObject({ status: 'cancelled', missed: true, durationMin: 20 })
  })
  it('the patient’s own hold on a slot is found to reuse after a lost reply', async () => {
    get.mockResolvedValue({ rows: [view({ code: 'H1', status: 'pending_payment', paymentRequired: true, holdExpiresAt: new Date(Date.now() + 60_000).toISOString() })] })
    expect((await findOwnHold('KDC-DR-1', { year: 2030, month: 0, day: 10 }, '10:30 AM'))?.code).toBe('H1')
    expect(await findOwnHold('KDC-DR-1', { year: 2030, month: 0, day: 10 }, '11:00 AM')).toBeNull()
  })
})

describe('a patient who entered the waiting room early', () => {
  it('stays upcoming (not "In progress" or "Not completed") while the doctor is late', async () => {
    const { isOverdue, isUpcoming } = require('../../src/store/appointments') as typeof import('../../src/store/appointments')
    const startsAt = new Date(Date.now() - 40 * 60_000).toISOString()
    get.mockImplementation(async (path: string) => (path.includes('scope=upcoming') ? { rows: [view({ code: 'W1', status: 'waiting', startsAt, lateMinutes: 45 })] } : { rows: [] }))
    const [a] = await listAppointments()
    expect(a).toMatchObject({ status: 'confirmed', waitingRoom: true, lateMinutes: 45 })
    expect(a.callLive).toBeUndefined()
    expect(isOverdue(a)).toBe(false)
    expect(isUpcoming(a)).toBe(true)
  })
})

describe('paging', () => {
  it('reads every page until a short one', async () => {
    const pages = [{ rows: Array(50).fill(1), total: 70 }, { rows: Array(20).fill(2), total: 70 }]
    const fetch = jest.fn(async (_path: string) => pages.shift()!)
    expect(await allRows(fetch, 'public/medicines', { q: 'dolo' })).toHaveLength(70)
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(['public/medicines?q=dolo&page=1&limit=50', 'public/medicines?q=dolo&page=2&limit=50'])
  })
  it('stops at the page cap', async () => {
    const fetch = jest.fn(async (_path: string) => ({ rows: Array(50).fill(0) }))
    await allRows(fetch, 'x', {}, { maxPages: 3 })
    expect(fetch).toHaveBeenCalledTimes(3)
  })
})

describe('doctor availability', () => {
  it('counts whole days ahead in India', () => {
    const now = Date.parse('2030-01-10T12:00:00Z')
    expect(daysAhead('2030-01-10T17:00:00Z', now)).toBe(0)
    expect(daysAhead('2030-01-10T19:00:00Z', now)).toBe(1) // after midnight IST
    expect(daysAhead(null, now)).toBeNull()
  })
})

describe('help', () => {
  it('uses the server’s FAQs, and a topic opens its answers', async () => {
    pub.mockImplementation(async (path: string) =>
      path.startsWith('public/faq-topics') ? [{ title: 'Payments & Refunds', articles: 3 }] : [{ id: 'F1', question: 'When is my refund?', answer: 'In 5–7 days.', topic: 'Payments & Refunds' }],
    )
    const r = await searchHelp('Payments & Refunds')
    expect(pub.mock.calls[1][0]).toContain('topic=Payments')
    expect(r.questions).toEqual([{ id: 'F1', question: 'When is my refund?', answer: 'In 5–7 days.' }])
  })
})

describe('today', () => {
  it('moves on at midnight in India', () => {
    refreshToday(Date.parse('2030-01-10T12:00:00Z'))
    expect(MOCK_TODAY).toEqual({ year: 2030, month: 0, day: 10 })
    expect(refreshToday(Date.parse('2030-01-10T18:40:00Z'))).toBe(true)
    expect(MOCK_TODAY).toEqual({ year: 2030, month: 0, day: 11 })
  })
})

describe('orders sync', () => {
  it('keeps tracking detail the list row lacks', () => {
    const tracked = { id: 'O1', stageTimes: ['a', 'b', 'c'], deliveryAttempts: [{ n: 1 }] } as never
    const row = { id: 'O1', stageTimes: ['a'] } as never
    expect(keepTracking([tracked], [row])[0]).toMatchObject({ stageTimes: ['a', 'b', 'c'], deliveryAttempts: [{ n: 1 }] })
  })
})
