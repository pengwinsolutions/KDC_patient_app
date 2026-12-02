/**
 * Live medicine orders against the newer server features: the patient cancels before packing
 * (refund or nothing charged, the 409 once packed), the delivery windows follow the server's pack
 * lead time, a prescription's catalogue code is matched first on reorder, the cart and checkout
 * show the server's quote (and the lines it flags), and the server's stage is shown as it is.
 * The http layer is mocked: no backend is needed.
 */
import React from 'react'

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
jest.doMock('@react-navigation/native', () => ({ useNavigation: () => ({ setOptions: jest.fn(), addListener: () => () => undefined }), useIsFocused: () => true }))
jest.doMock('../../src/store/toast', () => ({ ...jest.requireActual('../../src/store/toast'), showToast: jest.fn() }))

/** GET responses by path prefix; anything else is an empty list. */
const routes: Record<string, unknown> = {}
const get = jest.fn(async (path: string) => {
  const hit = Object.keys(routes)
    .sort((a, b) => b.length - a.length)
    .find((p) => path.startsWith(p))
  if (!hit) return []
  const v = routes[hit]
  if (v instanceof Error) throw v
  return v
})
const pub = jest.fn(async (path: string) => {
  if (path.startsWith('public/pharmacy/serviceable')) return { pincode: '500034', serviceable: true, restricted: false, message: '' }
  return get(path)
})
const post = jest.fn(async (_path: string, _body?: unknown): Promise<unknown> => ({}))
jest.doMock('../../src/services/live/http', () => {
  const actual = jest.requireActual('../../src/services/live/http')
  return { ...actual, api: { ...actual.api, get, pub, post } }
})
jest.doMock('../../src/services/live/sync', () => ({ ...jest.requireActual('../../src/services/live/sync'), syncOne: jest.fn(async () => undefined) }))

const { ServiceError } = require('../../src/services/errors') as typeof import('../../src/services/errors')
const { OrderTrackingScreen, CartScreen, CheckoutScreen } = require('../../src/screens/pharmacy') as typeof import('../../src/screens/pharmacy')
const { OrdersScreen } = require('../../src/screens/orders') as typeof import('../../src/screens/orders')
const { useOrders } = require('../../src/store/orders') as typeof import('../../src/store/orders')
const { useCart } = require('../../src/store/cart') as typeof import('../../src/store/cart')
const { useCatalog } = require('../../src/store/catalog') as typeof import('../../src/store/catalog')
const { useAddresses } = require('../../src/store/addresses') as typeof import('../../src/store/addresses')
const { applyCareRules, careRules } = require('../../src/services/live/doctors') as typeof import('../../src/services/live/doctors')
const { toDoc } = require('../../src/services/live/prescriptions') as typeof import('../../src/services/live/prescriptions')
const { toPharmacyOrder } = require('../../src/services/live/pharmacy') as typeof import('../../src/services/live/pharmacy')
const { rxCoverage } = require('../../src/domain/catalogue') as typeof import('../../src/domain/catalogue')
const { act } = require('react-test-renderer') as typeof import('react-test-renderer')
const { cleanup, nav, press, render, resetNav, textOf } = require('../../test-utils/harness') as typeof import('../../test-utils/harness')
const { showToast } = jest.requireMock('../../src/store/toast') as { showToast: jest.Mock }

const apiOrder = (patch: Record<string, unknown> = {}) => ({
  code: 'KDC-PH-500',
  status: 'confirmed',
  stage: 'Order confirmed',
  bill: { subtotal: 300, memberSaving: 30, deliveryFee: 39, total: 309 },
  paymentMethod: 'online',
  paymentStatus: 'paid',
  paidVia: 'UPI',
  paymentRequired: false,
  deliverySlot: '26 Nov, 9 AM–12 PM',
  address: { line: 'Flat 402, Lotus Residency', area: 'Banjara Hills', city: 'Hyderabad', pincode: '500034' },
  rxRequired: false,
  rxVerified: true,
  rider: null,
  placedAt: '2026-11-25T08:00:00.000Z',
  deliveredAt: null,
  cancellation: null,
  lines: [{ medicineCode: 'MED-TELMA', name: 'Telma 40 Tablet', qty: 2, unitPrice: 150 }],
  itemCount: 2,
  pharmacy: { code: 'PH-1', name: 'Apollo Pharmacy', locality: 'Jubilee Hills' },
  history: [{ from: null, to: 'placed', at: '2026-11-25T08:00:00.000Z' }],
  ...patch,
})

const medicine = (patch: Record<string, unknown> = {}) => ({
  code: 'MED-TELMA',
  name: 'Telma 40 Tablet',
  generic: 'Telmisartan 40mg',
  salts: ['Telmisartan'],
  brand: 'Glenmark',
  pack: 'Strip of 15',
  strength: '40 mg',
  mrp: 200,
  price: 150,
  discountPct: 25,
  rxRequired: false,
  inStock: true,
  category: { name: 'Heart', slug: 'heart' },
  photoUrl: null,
  ...patch,
})

const TELMA = { id: 'MED-TELMA', name: 'Telma 40 Tablet', generic: 'Telmisartan 40mg', brand: '', pack: '', mrp: 200, price: 150, rx: false, inStock: true, photo: '', category: '' }
const ADDRESS = { id: '11', label: 'Home' as const, line: 'Flat 402', area: 'Banjara Hills – 500034', phone: '', isDefault: true }

async function track(order: Record<string, unknown>) {
  routes['patient/pharmacy/orders/'] = order
  nav.params = { id: order.code as string }
  const r = await render(<OrderTrackingScreen />)
  return { r, text: textOf(r.root) }
}

/** Past the quote's debounce, with its answer rendered. */
const settleQuote = () => act(() => new Promise<void>((done) => setTimeout(done, 500)))

afterEach(cleanup)
beforeEach(() => {
  for (const k of Object.keys(routes)) delete routes[k]
  get.mockClear()
  post.mockReset()
  post.mockImplementation(async () => ({}))
  showToast.mockClear()
  resetNav()
  useOrders.setState({ pharmacy: [], diagnostics: [] })
  useCart.setState({ lines: [], prescription: null })
  useCatalog.setState({ medicines: [] })
})

describe('cancelling an order (live)', () => {
  it('before packing: a reason, the full refund for an online payment, then the cancelled order', async () => {
    const { r, text } = await track(apiOrder())
    expect(text).toContain('Cancel order')
    expect(text).not.toContain('To change or cancel it')
    await press(r.root, 'Cancel order')
    expect(textOf(r.root)).toContain('₹309 will be refunded to your original payment method')
    await press(r.root, 'Ordered by mistake')
    const cancelled = apiOrder({ status: 'cancelled', stage: 'Cancelled', cancellation: { reason: 'Cancelled by the patient: Ordered by mistake', at: '2026-11-25T09:00:00.000Z', refundAmount: '309.00' } })
    post.mockResolvedValueOnce(cancelled)
    routes['patient/pharmacy/orders/'] = cancelled
    await press(r.root, 'Yes, cancel order')
    expect(post).toHaveBeenCalledWith('patient/pharmacy/orders/KDC-PH-500/cancel', { reason: 'Ordered by mistake' })
    expect(showToast).toHaveBeenCalledWith('Order cancelled', 'success', '₹309 is being refunded to your original payment method.')
    const after = textOf(r.root)
    expect(after).toContain('This order was cancelled')
    expect(after).toContain('₹309 is being refunded')
    expect(after).not.toContain('Cancel order')
  })

  it('cash on delivery: nothing has been charged, and no reason is needed', async () => {
    const { r } = await track(apiOrder({ paymentMethod: 'cod', paymentStatus: 'pending', paidVia: null }))
    await press(r.root, 'Cancel order')
    expect(textOf(r.root)).toContain('Nothing has been charged')
    post.mockResolvedValueOnce(apiOrder({ paymentMethod: 'cod', status: 'cancelled', stage: 'Cancelled', cancellation: { reason: 'Cancelled by the patient', at: '2026-11-25T09:00:00.000Z', refundAmount: 0 } }))
    await press(r.root, 'Yes, cancel order')
    expect(post).toHaveBeenCalledWith('patient/pharmacy/orders/KDC-PH-500/cancel', {})
    expect(showToast).toHaveBeenCalledWith('Order cancelled', 'success', 'Nothing has been charged.')
  })

  it('packed already: no cancel button, support instead', async () => {
    const { text } = await track(apiOrder({ status: 'packed', stage: 'Packed at pharmacy' }))
    expect(text).not.toContain('Cancel order')
    expect(text).toContain('To change or cancel it, chat or call KDC+ support')
  })

  it('packed meanwhile (409): the server’s message, with Help', async () => {
    const { r } = await track(apiOrder())
    await press(r.root, 'Cancel order')
    const msg = 'The pharmacy has already packed this order, so it can’t be cancelled in the app. Please contact KDC+ support.'
    post.mockRejectedValueOnce(new ServiceError('conflict', msg))
    await press(r.root, 'Yes, cancel order')
    expect(textOf(r.root)).toContain(msg)
    await press(r.root, 'Help')
    expect(nav.navigate).toHaveBeenCalledWith('help')
  })
})

describe('delivery windows follow the server’s pack lead time (live)', () => {
  // 12:30 PM in India: the 2–5 PM window starts in 90 minutes.
  const at1230 = Date.parse('2026-11-30T07:00:00.000Z')
  afterEach(() => {
    jest.restoreAllMocks()
    applyCareRules({ pharmacyPackLeadMinutes: 60 })
  })

  it('reads rules.pharmacyPackLeadMinutes (60 by default)', async () => {
    expect(careRules.pharmacyPackLeadMinutes).toBe(60)
    jest.spyOn(Date, 'now').mockReturnValue(at1230)
    useCatalog.setState({ medicines: [TELMA] })
    useCart.setState({ lines: [{ medicineId: 'MED-TELMA', qty: 1 }], prescription: null })
    useAddresses.setState({ items: [ADDRESS], selectedId: '11' })
    expect(textOf((await render(<CheckoutScreen />)).root)).toContain('2–5 PM')
    await cleanup()
    applyCareRules({ pharmacyPackLeadMinutes: 120 })
    const text = textOf((await render(<CheckoutScreen />)).root)
    expect(text).not.toContain('2–5 PM')
    expect(text).toContain('5–8 PM')
  })
})

describe('reorder by the prescription’s catalogue code (live)', () => {
  const { orderPrescription } = require('../../src/flows/prescriptions') as typeof import('../../src/flows/prescriptions')
  const view = (items: { name: string; generic: string; medicineCode?: string | null }[]) =>
    ({
      code: 'KDC-RX-9', status: 'issued', active: true, appointmentCode: 'A-1', mode: 'video',
      doctor: { code: 'D1', name: 'Dr. A', qualification: null, specialty: null, regNo: null, council: null, clinic: null },
      patient: { memberId: null, name: 'Asha', age: 30, gender: 'female' }, vitals: null, diagnosis: [],
      items: items.map((i) => ({ medicineId: 7, strength: null, dosage: '', frequency: '', duration: '', food: null, instructions: null, ...i })),
      advice: [], investigations: [], followUp: { required: false, date: null, mode: null, note: null }, issuedAt: '2026-11-20T08:00:00.000Z', validUntil: null,
    }) as never

  it('keeps medicineCode from the prescription view', () => {
    expect(toDoc(view([{ name: 'Telma 40', generic: 'Telmisartan', medicineCode: 'MED-TELMA' }])).medicines[0].medicineCode).toBe('MED-TELMA')
    expect(toDoc(view([{ name: 'Telma 40', generic: 'Telmisartan', medicineCode: null }])).medicines[0]).not.toHaveProperty('medicineCode')
  })

  it('matches the code exactly, whatever the name says, and the prescription covers it', async () => {
    routes['public/medicines/MED-TELMA'] = medicine({ rxRequired: true })
    const r = await orderPrescription(toDoc(view([{ name: 'BP tablet (as discussed)', generic: '', medicineCode: 'MED-TELMA' }])), 'Dr. A')
    expect(r.added.map((m) => m.id)).toEqual(['MED-TELMA'])
    expect(r.notFound).toEqual([])
    expect(get).toHaveBeenCalledWith('public/medicines/MED-TELMA')
    const { lines, prescription } = useCart.getState()
    expect(lines).toEqual([{ medicineId: 'MED-TELMA', qty: 1 }])
    expect(rxCoverage(lines, useCatalog.getState().medicines, prescription, []).covered).toBe(true)
  })

  it('falls back to the name matcher when the code isn’t sold', async () => {
    routes['public/medicines/MED-GONE'] = new ServiceError('not_found', 'Medicine not found')
    routes['public/medicines?q=telma'] = { rows: [medicine()], total: 1, page: 1, pageSize: 50 }
    const r = await orderPrescription(toDoc(view([{ name: 'Telma 40', generic: 'Telmisartan', medicineCode: 'MED-GONE' }])), 'Dr. A')
    expect(r.added.map((m) => m.id)).toEqual(['MED-TELMA'])
  })
})

describe('the server’s quote in the cart and at checkout (live)', () => {
  const quote = (patch: Record<string, unknown> = {}) => ({
    lines: [
      { medicineCode: 'MED-TELMA', name: 'Telma 40 Tablet', qty: 2, unitPrice: 150, mrp: 200, lineTotal: 300, rxRequired: false, available: true, problem: null },
    ],
    bill: { subtotal: '300.00', memberSaving: 30, deliveryFee: 0, total: 270 },
    rxRequired: false,
    freeDeliveryAbove: 250,
    ...patch,
  })

  beforeEach(() => {
    routes['public/medicines/'] = medicine()
    useCatalog.setState({ medicines: [TELMA] })
    useCart.setState({ lines: [{ medicineId: 'MED-TELMA', qty: 2 }], prescription: null })
  })

  it('the cart shows the local estimate at once, then the server’s bill', async () => {
    post.mockImplementation(async (path: string) => (path === 'patient/pharmacy/orders/quote' ? quote() : {}))
    const r = await render(<CartScreen />)
    expect(textOf(r.root)).toContain('Total before delivery')
    await settleQuote()
    expect(post).toHaveBeenCalledWith('patient/pharmacy/orders/quote', { lines: [{ medicineCode: 'MED-TELMA', qty: 2 }] })
    const text = textOf(r.root)
    expect(text).toContain('KDC+ Plus saving')
    expect(text).toContain('− ₹30')
    expect(text).toContain('Total payable')
    expect(text).toContain('₹270')
    expect(text).not.toContain('Total before delivery')
  })

  it('offline: the local estimate stays', async () => {
    post.mockRejectedValue(new ServiceError('unavailable', 'You’re offline.'))
    useCart.setState({ lines: [{ medicineId: 'MED-TELMA', qty: 3 }], prescription: null })
    const r = await render(<CartScreen />)
    await settleQuote()
    expect(textOf(r.root)).toContain('Total before delivery')
    expect(textOf(r.root)).toContain('₹450')
  })

  it('flags a line the server can’t sell and holds checkout', async () => {
    useCart.setState({ lines: [{ medicineId: 'MED-TELMA', qty: 4 }], prescription: null })
    post.mockResolvedValue(
      quote({
        lines: [{ medicineCode: 'MED-TELMA', name: 'Telma 40 Tablet', qty: 4, unitPrice: 150, mrp: 200, lineTotal: 600, rxRequired: false, available: false, problem: 'Only 1 left in stock' }],
        bill: { subtotal: 0, memberSaving: 0, deliveryFee: 0, total: 0 },
      }),
    )
    const r = await render(<CartScreen />)
    await settleQuote()
    expect(textOf(r.root)).toContain('Telma 40 Tablet: Only 1 left in stock')
    await press(r.root, 'Proceed to checkout')
    expect(nav.navigate).not.toHaveBeenCalledWith('pharmacy-checkout')
    expect(showToast).toHaveBeenCalledWith('Change or remove the flagged medicines first', 'caution', 'Telma 40 Tablet: Only 1 left in stock')
  })

  it('checkout charges the server’s total', async () => {
    useCart.setState({ lines: [{ medicineId: 'MED-TELMA', qty: 5 }], prescription: null })
    useAddresses.setState({ items: [ADDRESS], selectedId: '11' })
    post.mockResolvedValue(quote({ bill: { subtotal: 750, memberSaving: 75, deliveryFee: 0, total: 675 } }))
    const r = await render(<CheckoutScreen />)
    await settleQuote()
    expect(textOf(r.root)).toContain('Place order · ₹675')
  })
})

describe('the server’s stage, as it is (live)', () => {
  it('the tracking caption and the orders list say what the server says', async () => {
    const finding = apiOrder({ status: 'placed', stage: 'Finding a pharmacy', rxRequired: true, rxVerified: false, pharmacy: null })
    const { text } = await track(finding)
    expect(text).toContain('Finding a pharmacy')
    await cleanup()
    useOrders.setState({ pharmacy: [toPharmacyOrder(finding as never), toPharmacyOrder(apiOrder({ code: 'KDC-PH-2', status: 'placed', stage: 'Pharmacist checking prescription', rxRequired: true, rxVerified: false }) as never)], diagnostics: [] })
    const list = textOf((await render(<OrdersScreen />)).root)
    expect(list).toContain('Finding a pharmacy')
    expect(list).toContain('Pharmacist checking prescription')
    expect(list).not.toContain('Checking prescription ')
  })
})
