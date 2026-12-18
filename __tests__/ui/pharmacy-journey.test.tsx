/**
 * The live medicine journey: search errors, the medicine page, the cart (stock re-read from the
 * server, sold-out lines, what a reorder couldn't add), checkout (one order per tap) and order
 * tracking through every state (prescription check, rejection with the pharmacist's reason,
 * cancellation and refund, on the way with the code, delivered, not found). The http layer is
 * mocked: no backend is needed.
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
jest.doMock('../../src/services/live/http', () => {
  const actual = jest.requireActual('../../src/services/live/http')
  return { ...actual, api: { ...actual.api, get, pub, post: jest.fn() } }
})
jest.doMock('../../src/services/live/sync', () => ({ ...jest.requireActual('../../src/services/live/sync'), syncOne: jest.fn(async () => undefined) }))

const { ServiceError } = require('../../src/services/errors') as typeof import('../../src/services/errors')
const { OrderTrackingScreen, CartScreen, CheckoutScreen, MedicineDetailScreen, MedicineSearchScreen, UploadScreen } = require('../../src/screens/pharmacy') as typeof import('../../src/screens/pharmacy')
const { OrdersScreen } = require('../../src/screens/orders') as typeof import('../../src/screens/orders')
const { useOrders } = require('../../src/store/orders') as typeof import('../../src/store/orders')
const { useCart } = require('../../src/store/cart') as typeof import('../../src/store/cart')
const { useCatalog } = require('../../src/store/catalog') as typeof import('../../src/store/catalog')
const { useAddresses } = require('../../src/store/addresses') as typeof import('../../src/store/addresses')
const { useCheckout } = require('../../src/flows/payment') as typeof import('../../src/flows/payment')
const { act } = require('react-test-renderer') as typeof import('react-test-renderer')
const { cleanup, nav, press, pressable, render, resetNav, textOf } = require('../../test-utils/harness') as typeof import('../../test-utils/harness')
const { showToast } = jest.requireMock('../../src/store/toast') as { showToast: jest.Mock }

const apiOrder = (patch: Record<string, unknown> = {}) => ({
  code: 'KDC-PH-500',
  status: 'placed',
  stage: 'Pharmacist checking prescription',
  bill: { subtotal: 300, memberSaving: 30, deliveryFee: 39, total: 309 },
  paymentMethod: 'online',
  paymentStatus: 'paid',
  paidVia: 'UPI',
  paymentRequired: false,
  deliverySlot: '26 Nov, 9 AM–12 PM',
  address: { line: 'Flat 402, Lotus Residency', area: 'Banjara Hills', city: 'Hyderabad', pincode: '500034' },
  rxRequired: true,
  rxVerified: false,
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
  rxRequired: true,
  inStock: true,
  category: { name: 'Heart', slug: 'heart' },
  photoUrl: null,
  about: 'Lowers blood pressure.',
  sideEffects: ['Dizziness'],
  ...patch,
})

async function track(order: Record<string, unknown>) {
  routes['patient/pharmacy/orders/'] = order
  nav.params = { id: order.code as string }
  const r = await render(<OrderTrackingScreen />)
  return { r, text: textOf(r.root) }
}

afterEach(cleanup)
beforeEach(() => {
  for (const k of Object.keys(routes)) delete routes[k]
  get.mockClear()
  showToast.mockClear()
  resetNav()
  useOrders.setState({ pharmacy: [], diagnostics: [] })
  useCart.setState({ lines: [], prescription: null })
  useCheckout.getState().clear()
})

describe('order tracking (live)', () => {
  it('while the pharmacist checks the prescription: says who, and shows the pharmacy', async () => {
    const { text } = await track(apiOrder())
    expect(text).toContain('Checking your prescription')
    expect(text).toContain('Being checked by the pharmacist at Apollo Pharmacy')
    expect(text).toContain('Partner pharmacy · Jubilee Hills')
    expect(text).toContain('Checking Rx')
    // The labelled stepper, and the bill as the server charged it.
    expect(text).toContain('Placed Rx verified Packed On the way Delivered')
    expect(text).toContain('Member saving')
    expect(text).toContain('₹309')
    expect(text).toContain('26 Nov · 9 AM–12 PM')
    expect(text).not.toContain('Download invoice')
  })

  it('a rejected prescription: the pharmacist’s reason, the refund, and a way to upload a new one', async () => {
    const { r, text } = await track(
      apiOrder({ status: 'cancelled', stage: 'Cancelled', cancellation: { reason: 'Prescription not valid: the doctor’s registration number is missing', at: '2026-11-25T09:00:00.000Z', refundAmount: '309.00' } }),
    )
    expect(text).toContain('Prescription not accepted')
    expect(text).toContain('Your prescription wasn’t accepted')
    expect(text).toContain('The pharmacist at Apollo Pharmacy couldn’t accept it: the doctor’s registration number is missing')
    expect(text).toContain('₹309 is being refunded')
    expect(text).not.toContain('Step 1 of 5')
    await press(r.root, 'Upload a new prescription')
    expect(useCart.getState().lines).toEqual([{ medicineId: 'MED-TELMA', qty: 2 }])
    expect(nav.navigate).toHaveBeenCalledWith('rx-upload')
  })

  it('a cancelled cash order: the reason, nothing charged, order again', async () => {
    const { text } = await track(apiOrder({ status: 'cancelled', stage: 'Cancelled', paymentMethod: 'cod', rxRequired: false, cancellation: { reason: 'Out of stock at every pharmacy', at: '2026-11-25T09:00:00.000Z', refundAmount: 0 } }))
    expect(text).toContain('Order cancelled')
    expect(text).toContain('Reason: Out of stock at every pharmacy.')
    expect(text).toContain('It was cash on delivery, so nothing was charged.')
    expect(text).toContain('Order again')
  })

  it('on the way: the delivery code big and near the top, with the rider', async () => {
    const { text } = await track(apiOrder({ status: 'out_for_delivery', stage: 'Out for delivery', rxVerified: true, deliveryOtp: '4821', rider: { name: 'Imran Shaikh', mobile: null, kind: 'kdc_agent', agentCode: 'AG-0042' } }))
    expect(text).toContain('On its way to you')
    expect(text).toContain('Delivery code 4 8 2 1')
    expect(text).toContain('KDC+ never asks for it by phone or message.')
    expect(text).toContain('KDC+ agent AG-0042')
    expect(text.indexOf('Delivery code')).toBeLessThan(text.indexOf('Progress'))
    // On the way is the step in progress; it isn't delivered until the code is given.
    expect(text).toContain('Step 4 of 5 · On the way')
    expect(text).not.toContain('Step 5 of 5')
  })

  it('store pickup: ready at the store, never "on its way" or "delivery"', async () => {
    const store = { name: 'Apollo Pharmacy', address: 'Road 36', phone: null, lat: null, lng: null }
    const { text } = await track(apiOrder({ status: 'out_for_delivery', stage: 'Ready for pickup', fulfilment: 'pickup', store, paymentMethod: 'cod', paymentStatus: 'pending', rxVerified: true, deliveryOtp: '4821', bill: { subtotal: 300, memberSaving: 30, deliveryFee: 0, total: 270 } }))
    expect(text).toContain('Placed Rx verified Packed Ready Collected')
    expect(text).toContain('Step 4 of 5 · Ready')
    expect(text).toContain('Pay at the store')
    expect(text).toContain('To pay at the store')
    expect(text).toContain('Pickup details')
    expect(text).not.toMatch(/on its way|on the way|delivery|delivered/i)
  })

  it('delivered: green, the invoice, no code', async () => {
    const { text } = await track(apiOrder({ status: 'delivered', stage: 'Delivered', rxVerified: true, deliveredAt: '2026-11-26T05:00:00.000Z' }))
    expect(text).toContain('Delivered')
    expect(text).toContain('Download invoice')
    expect(text).not.toContain('Delivery code')
    expect(text).not.toContain('To change or cancel it')
  })

  it('waiting for payment: pay now, not "placed"', async () => {
    const { text } = await track(apiOrder({ status: 'pending_payment', stage: 'Waiting for payment', paymentRequired: true, paymentStatus: 'pending', holdExpiresAt: new Date(Date.now() + 600_000).toISOString() }))
    expect(text).toContain('Waiting for your payment')
  })

  it('an order that can’t be found says so and leads back to the orders', async () => {
    routes['patient/pharmacy/orders/'] = new ServiceError('not_found', 'Order not found')
    nav.params = { id: 'KDC-PH-NOPE' }
    const r = await render(<OrderTrackingScreen />)
    expect(textOf(r.root)).toContain('We couldn’t find this order')
    await press(r.root, 'Go to my orders')
    expect(nav.navigate).toHaveBeenCalledWith('orders-home', { tab: 'orders' })
  })
})

describe('uploading a prescription with an empty cart (live)', () => {
  const { useUploads } = require('../../src/store/uploads') as typeof import('../../src/store/uploads')
  afterEach(() => useUploads.setState({ items: [] }))

  it('attaches it and goes on to the medicines, not back to the empty cart', async () => {
    useUploads.setState({ items: [{ id: 'up1', name: 'rx.jpg', size: '1 MB', progress: 100, status: 'done' }] as never })
    const r = await render(<UploadScreen />)
    await press(r.root, 'Continue')
    expect(useCart.getState().prescription).toMatchObject({ source: 'upload', uploadId: 'up1' })
    expect(nav.navigate).toHaveBeenCalledWith('medicine-search', { params: { q: '' } })
    expect(nav.navigate).not.toHaveBeenCalledWith('cart')
  })

  it('with nothing uploaded, asks for a prescription', async () => {
    const r = await render(<UploadScreen />)
    await press(r.root, 'Continue')
    expect(showToast).toHaveBeenCalledWith('Add a prescription to continue', 'caution')
    expect(nav.navigate).not.toHaveBeenCalled()
  })
})

describe('the Orders tab (live)', () => {
  it('with no orders, says so and offers a new order', async () => {
    const r = await render(<OrdersScreen />)
    expect(textOf(r.root)).toContain('No orders yet')
  })

  it('a rejected prescription reads as such in the list', async () => {
    const { toPharmacyOrder } = require('../../src/services/live/pharmacy') as typeof import('../../src/services/live/pharmacy')
    useOrders.setState({
      pharmacy: [
        toPharmacyOrder(apiOrder({ code: 'KDC-PH-1', status: 'cancelled', stage: 'Cancelled', cancellation: { reason: 'Prescription not valid: unreadable', at: '2026-11-25T09:00:00.000Z', refundAmount: 0 } }) as never),
        toPharmacyOrder(apiOrder({ code: 'KDC-PH-2' }) as never),
      ],
      diagnostics: [],
    })
    const text = textOf((await render(<OrdersScreen />)).root)
    expect(text).toContain('Prescription not accepted')
    expect(text).toContain('Pharmacist checking prescription')
  })
})

describe('medicines (live)', () => {
  it('the search says when it couldn’t load, and retries', async () => {
    routes['public/medicines'] = new ServiceError('unavailable', 'You’re offline.')
    nav.params = { q: 'telma' }
    const r = await render(<MedicineSearchScreen />)
    expect(textOf(r.root)).toContain('We couldn’t load medicines')
    routes['public/medicines'] = { rows: [medicine()], total: 1, page: 1, pageSize: 50 }
    await press(r.root, 'Try again')
    expect(textOf(r.root)).toContain('Telma 40 Tablet')
  })

  it('the search keeps “View cart” pinned at the bottom, not after the last result', async () => {
    const { ScrollView } = require('react-native') as typeof import('react-native')
    routes['public/medicines'] = { rows: [medicine()], total: 1, page: 1, pageSize: 50 }
    routes['public/medicines/'] = medicine()
    nav.params = { q: 'telma' }
    useCart.setState({ lines: [{ medicineId: 'MED-TELMA', qty: 2 }], prescription: null })
    const r = await render(<MedicineSearchScreen />)
    expect(textOf(r.root)).toContain('View cart')
    expect(textOf(r.root)).toContain('2 items in your cart')
    // Outside the scrolling list: always on screen, however long the results.
    expect(textOf(r.root.findByType(ScrollView))).not.toContain('View cart')
    expect(textOf(r.root.findByType(ScrollView))).toContain('Telma 40 Tablet')
  })

  it('the medicine page shows the server’s facts only, and no more than the order limit', async () => {
    routes['public/medicines/'] = medicine()
    nav.params = { id: 'MED-TELMA' }
    useCart.setState({ lines: [{ medicineId: 'MED-TELMA', qty: 10 }], prescription: null })
    const text = textOf((await render(<MedicineDetailScreen />)).root)
    expect(text).toContain('Rx required')
    expect(text).toContain('25% off')
    expect(text).not.toContain('Mar 2028')
    expect(text).not.toContain('Below 30°C')
    expect(text).toContain('10 in cart (the most per order)')
  })

  it('an out-of-stock medicine page can’t be added', async () => {
    routes['public/medicines/'] = medicine({ inStock: false })
    nav.params = { id: 'MED-TELMA' }
    const text = textOf((await render(<MedicineDetailScreen />)).root)
    expect(text).toContain('Out of stock')
    expect(text).not.toContain('Add to cart')
  })
})

describe('the cart (live)', () => {
  it('re-reads stock: a sold-out line is flagged, removable, and blocks checkout', async () => {
    useCatalog.setState({ medicines: [{ id: 'MED-TELMA', name: 'Telma 40 Tablet', generic: '', brand: '', pack: '', mrp: 200, price: 150, rx: false, inStock: true, photo: '', category: '' }] })
    routes['public/medicines/'] = medicine({ inStock: false, rxRequired: false })
    useCart.setState({ lines: [{ medicineId: 'MED-TELMA', qty: 1 }], prescription: null })
    const r = await render(<CartScreen />)
    expect(get).toHaveBeenCalledWith('public/medicines/MED-TELMA')
    expect(textOf(r.root)).toContain('Telma 40 Tablet is out of stock')
    await press(r.root, 'Proceed to checkout')
    expect(showToast).toHaveBeenCalledWith('Remove out-of-stock medicines first', 'caution', 'Telma 40 Tablet')
    expect(nav.navigate).not.toHaveBeenCalledWith('pharmacy-checkout')
    await press(r.root, 'Remove Telma 40 Tablet')
    expect(useCart.getState().lines).toEqual([])
  })

  it('says what a reorder couldn’t add', async () => {
    useCatalog.setState({ medicines: [{ id: 'MED-TELMA', name: 'Telma 40 Tablet', generic: '', brand: '', pack: '', mrp: 200, price: 150, rx: false, inStock: true, photo: '', category: '' }] })
    routes['public/medicines/'] = medicine({ rxRequired: false })
    useCart.setState({ lines: [{ medicineId: 'MED-TELMA', qty: 1 }], prescription: { source: 'kdc', label: 'Dr. A · KDC-RX-1', code: 'KDC-RX-1', notFound: ['Zyx 5'], unavailable: ['Rosuvas 10'] } })
    const text = textOf((await render(<CartScreen />)).root)
    expect(text).toContain('Couldn’t add 2 medicines from your prescription')
    expect(text).toContain('Not sold on KDC+: Zyx 5.')
    expect(text).toContain('Out of stock: Rosuvas 10.')
  })
})

describe('checkout (live)', () => {
  it('a double tap places one order', async () => {
    useCatalog.setState({ medicines: [{ id: 'MED-TELMA', name: 'Telma 40 Tablet', generic: '', brand: '', pack: '', mrp: 200, price: 150, rx: false, inStock: true, photo: '', category: '' }] })
    useCart.setState({ lines: [{ medicineId: 'MED-TELMA', qty: 1 }], prescription: null })
    useAddresses.setState({ items: [{ id: '11', label: 'Home', line: 'Flat 402', area: 'Banjara Hills – 500034', phone: '', isDefault: true }], selectedId: '11' })
    const r = await render(<CheckoutScreen />)
    const button = pressable(r.root, 'Place order')
    await act(async () => {
      await Promise.all([button.props.onPress(), button.props.onPress()])
    })
    expect(nav.navigate.mock.calls.filter((c) => c[0] === 'st-payment-processing')).toHaveLength(1)
  })
})

describe('reorder from a KDC+ prescription (live)', () => {
  const { orderPrescription, reorderSummary } = require('../../src/flows/prescriptions') as typeof import('../../src/flows/prescriptions')
  const doc = (medicines: { name: string; generic: string; strength?: string }[], active = true) =>
    ({ id: 'KDC-RX-9', doctorId: 'D1', date: '', time: '', patient: { name: '', age: 0, gender: '', id: '' }, vitals: { bp: '', pulse: '', weight: '', spo2: '' }, diagnosis: [], medicines: medicines.map((m) => ({ ...m, dosage: '', frequency: '', duration: '', note: '' })), advice: [], investigations: [], followUp: '', active }) as never

  beforeEach(() => useCatalog.setState({ medicines: [] }))

  it('finds medicines however the name is written, searching the catalogue, and lists what it couldn’t', async () => {
    routes['public/medicines?q=telma'] = { rows: [medicine({ name: 'Telma 40mg Tablet' }), medicine({ code: 'MED-T80', name: 'Telma 80mg Tablet' })], total: 2, page: 1, pageSize: 50 }
    routes['public/medicines?q=rosuvas'] = { rows: [medicine({ code: 'MED-ROSU', name: 'Rosuvas 10 Tablet', generic: 'Rosuvastatin 10mg', inStock: false })], total: 1, page: 1, pageSize: 50 }
    const r = await orderPrescription(doc([{ name: 'TELMA-40 tab', generic: 'Telmisartan' }, { name: 'Rosuvas 10', generic: 'Rosuvastatin' }, { name: 'Zyxo 5', generic: '' }]), 'Dr. A')
    expect(r.added.map((m) => m.id)).toEqual(['MED-TELMA'])
    expect(r.unavailable).toEqual(['Rosuvas 10'])
    expect(r.notFound).toEqual(['Zyxo 5'])
    expect(useCart.getState().lines).toEqual([{ medicineId: 'MED-TELMA', qty: 1 }])
    expect(useCart.getState().prescription).toMatchObject({ source: 'kdc', code: 'KDC-RX-9', notFound: ['Zyxo 5'], unavailable: ['Rosuvas 10'] })
    expect(reorderSummary(r, 3)).toEqual({ title: '1 of 3 added', body: 'Not available: Zyxo 5, Rosuvas 10', tone: 'caution' })
  })

  it('an expired prescription adds the medicines but isn’t attached (checkout would refuse it)', async () => {
    useCatalog.setState({ medicines: [{ id: 'MED-TELMA', name: 'Telma 40 Tablet', generic: 'Telmisartan 40mg', brand: '', pack: '', mrp: 200, price: 150, rx: true, inStock: true, photo: '', category: '' }] })
    const r = await orderPrescription(doc([{ name: 'Telma 40', generic: 'Telmisartan' }], false), 'Dr. A')
    expect(r.expired).toBe(true)
    expect(useCart.getState().lines).toEqual([{ medicineId: 'MED-TELMA', qty: 1 }])
    expect(useCart.getState().prescription).toBeNull()
  })
})

describe('a delivery window that closes while paying (live)', () => {
  it('fails as "choose another window", not a retry of the same one', async () => {
    const { runLivePayment } = require('../../src/services/live/flows-payment') as typeof import('../../src/services/live/flows-payment')
    const { api } = require('../../src/services/live/http') as { api: { post: jest.Mock } }
    useAddresses.setState({ items: [{ id: '11', label: 'Home', line: 'Flat 402', area: 'Banjara Hills – 500034', phone: '', isDefault: true }], selectedId: '11' })
    const msg = 'That delivery window has started or starts too soon for the pharmacy to pack your order. Please choose a later one.'
    api.post.mockRejectedValueOnce(new ServiceError('invalid', msg, 'slot'))
    const intent = { kind: 'pharmacy' as const, amount: 150, title: '', subtitle: '', lines: [{ medicineId: 'MED-TELMA', qty: 1 }], address: '', slot: 'Today, 5–8 PM', bill: { base: 150, platformFee: 0, discount: 0, total: 150 }, itemCount: 1 }
    await expect(runLivePayment(intent, null, jest.fn())).resolves.toEqual({ ok: false, reason: msg, slotGone: true })
  })
})
