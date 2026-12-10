/**
 * Live checkout's Idempotency-Key on the create calls (pharmacy order, lab booking, membership):
 * one key per purchase attempt, made before the create call and sent with it; reused when the
 * create got no answer (a timeout may still have created it on the server); a new key once the
 * hold exists, after the server answered, or for a different purchase.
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
jest.doMock('../../src/services/live/checkout', () => ({ payFor: jest.fn(async () => ({ status: 'cancelled' })), paidLater: jest.fn(async () => null) }))

const { ServiceError } = require('../../src/services/errors') as typeof import('../../src/services/errors')
const payment = require('../../src/services/live/flows-payment') as typeof import('../../src/services/live/flows-payment')
const flows = require('../../src/services/live/flows-commerce') as typeof import('../../src/services/live/flows-commerce')
const { useAddresses } = require('../../src/store/addresses') as typeof import('../../src/store/addresses')

const plus = { kind: 'membership' as const, amount: 2950, title: 'KDC+ Plus', subtitle: '', planId: 'annual', planName: '12 months' }
const keyOf = (call: number) => post.mock.calls[call][2] as string | undefined
const keep = jest.fn()
const offline = () => new ServiceError('unavailable', 'You seem to be offline.')

beforeEach(() => {
  post.mockReset()
  keep.mockReset()
  payment.resetHoldKeys()
  useAddresses.setState({ items: [{ id: '11', label: 'Home', line: 'Flat 402', area: 'Banjara Hills – 500034', phone: '+91 70001 00002', isDefault: true }], selectedId: '11' })
})

describe('the create call’s Idempotency-Key', () => {
  it('is reused when the create got no answer, and new once the hold exists', async () => {
    post.mockRejectedValueOnce(offline())
    expect(await payment.runLivePayment(plus, null, keep)).toMatchObject({ ok: false })
    expect(keep).not.toHaveBeenCalled()
    const first = keyOf(0)
    expect(first).toMatch(/^hold-/)
    expect(post).toHaveBeenCalledWith('patient/membership', { planCode: 'annual' }, first)

    // The retry sends the same key: the server answers with the purchase the timed-out call made.
    post.mockResolvedValueOnce({ code: 'KDC-MB-1', total: 2950 })
    expect(await payment.runLivePayment(plus, null, keep)).toMatchObject({ ok: false, cancelled: true })
    expect(keyOf(1)).toBe(first)
    expect(keep).toHaveBeenCalledWith(expect.objectContaining({ hold: expect.objectContaining({ purposeCode: 'KDC-MB-1' }) }))

    // A later, genuinely new purchase gets a new key.
    post.mockResolvedValueOnce({ code: 'KDC-MB-2', total: 2950 })
    await payment.runLivePayment(plus, null, keep)
    expect(keyOf(2)).toMatch(/^hold-/)
    expect(keyOf(2)).not.toBe(first)
  })

  it('is new after the server answered (nothing was created) and for a different purchase', async () => {
    post.mockRejectedValueOnce(new ServiceError('conflict', 'KDC+ Plus is not available right now.'))
    await payment.runLivePayment(plus, null, keep)
    post.mockRejectedValueOnce(offline())
    await payment.runLivePayment(plus, null, keep)
    expect(keyOf(1)).not.toBe(keyOf(0))
    post.mockRejectedValueOnce(offline())
    await payment.runLivePayment({ ...plus, planId: 'quarter' }, null, keep)
    expect(keyOf(2)).not.toBe(keyOf(1))
  })

  it('keeps the key for the same purchase only for a while', () => {
    const now = Date.now()
    const k = payment.holdKeyFor('p', now)
    expect(payment.holdKeyFor('p', now + 60_000)).toBe(k)
    expect(payment.holdKeyFor('p', now + 11 * 60_000)).not.toBe(k)
  })

  it('is sent on the pharmacy order and the lab booking', async () => {
    post.mockRejectedValue(offline())
    const order = { kind: 'pharmacy' as const, amount: 120, title: 'Medicine order', subtitle: '', lines: [{ medicineId: 'MED-1', qty: 1 }], address: '', slot: 'Tomorrow, 9–12 PM', bill: { base: 120, platformFee: 0, discount: 0, total: 120 }, itemCount: 1 }
    await expect(flows.holdPharmacy(order, false, 'hold-a')).rejects.toThrow()
    expect(post).toHaveBeenLastCalledWith('patient/pharmacy/orders', expect.objectContaining({ addressId: 11, paymentMethod: 'cod' }), 'hold-a')
    const lab = { kind: 'diagnostic' as const, amount: 350, title: 'CBC', subtitle: '', testId: 'T-1', labId: 'L-1', method: 'Lab Visit' as const, date: { year: 2026, month: 10, day: 27 }, time: '7:00 AM', address: '', bill: { base: 350, platformFee: 0, discount: 0, total: 350 }, testName: 'CBC' }
    await expect(flows.holdDiagnostic(lab, true, 'hold-b')).rejects.toThrow()
    expect(post).toHaveBeenLastCalledWith('patient/diagnostics/bookings', expect.objectContaining({ testCodes: ['T-1'], method: 'lab_visit' }), 'hold-b')
    // Without a key (direct calls), nothing extra is sent.
    await expect(flows.holdPharmacy(order, false)).rejects.toThrow()
    expect(post.mock.calls.at(-1)).toHaveLength(2)
  })
})

describe('prescription uploads sent with a medicine order', () => {
  const { useUploads } = require('../../src/store/uploads') as typeof import('../../src/store/uploads')
  const { useCart } = require('../../src/store/cart') as typeof import('../../src/store/cart')
  const placed = {
    code: 'KDC-PH-9', status: 'placed', stage: 'Order confirmed', bill: { subtotal: 120, memberSaving: 0, deliveryFee: 0, total: 120 },
    paymentMethod: 'cod', paymentStatus: 'pending', paidVia: null, paymentRequired: false, deliverySlot: '26 Nov, 9 AM–12 PM',
    address: { line: '1 Road', area: 'Banjara Hills' }, rxRequired: true, rxVerified: false, rider: null, placedAt: '2026-11-25T08:00:00.000Z',
    deliveredAt: null, cancellation: null, lines: [{ medicineCode: 'MED-1', name: 'Dolo 650', qty: 1, unitPrice: 120 }], itemCount: 1, pharmacy: { name: 'Apollo' },
  }
  const order = { kind: 'pharmacy' as const, amount: 120, title: 'Medicine order', subtitle: '', lines: [{ medicineId: 'MED-1', qty: 1 }], address: '', slot: 'Tomorrow, 9–12 PM', bill: { base: 120, platformFee: 0, discount: 0, total: 120 }, itemCount: 1 }

  it('are not sent again with the next order once the server attached them', async () => {
    useUploads.setState({ items: [{ id: 'up1', name: 'rx.jpg', size: '1 MB', kind: 'image', progress: 100, status: 'done', fileId: 101 }] })
    useCart.setState({ prescription: { source: 'upload', uploadId: 'up1', label: 'rx.jpg' } as never })
    post.mockResolvedValueOnce(placed)
    await flows.holdPharmacy(order, false)
    expect(post).toHaveBeenLastCalledWith('patient/pharmacy/orders', expect.objectContaining({ prescriptionFileIds: [101] }))
    expect(useUploads.getState().items).toEqual([])
    expect(useCart.getState().prescription).toBeNull()
  })

  it('stay when the order wasn’t created', async () => {
    useUploads.setState({ items: [{ id: 'up2', name: 'rx.jpg', size: '1 MB', kind: 'image', progress: 100, status: 'done', fileId: 102 }] })
    useCart.setState({ prescription: { source: 'upload', uploadId: 'up2', label: 'rx.jpg' } as never })
    post.mockRejectedValueOnce(new ServiceError('invalid', 'Out of stock'))
    await expect(flows.holdPharmacy(order, false)).rejects.toThrow()
    expect(useUploads.getState().items).toHaveLength(1)
    expect(useCart.getState().prescription).not.toBeNull()
  })
})
