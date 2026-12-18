/**
 * Medicine journey rules that need no screen: matching prescribed names to the catalogue, Rx
 * coverage against the attached prescription, the per-medicine order limit, delivery windows on
 * India's clock, and the live order mapping's new fields.
 */
import { findPrescribed, MAX_QTY_PER_ITEM, normaliseMedicineName, prescribedMatch, rxCoverage } from '../../src/domain/catalogue'
import { awaitsRxCheck, isRxRejected, pharmacyRow, rxRejectionNote } from '../../src/domain/orderTracking'
import { useCart } from '../../src/store/cart'
import type { Medicine } from '../../src/types'

const med = (id: string, name: string, generic = '', inStock = true, rx = true): Medicine => ({ id, name, generic, brand: '', pack: '', mrp: 100, price: 100, rx, inStock, photo: '', category: '' })

describe('matching prescribed medicines to the catalogue', () => {
  it('normalises case, punctuation, dosage forms, packs and how the strength is written', () => {
    expect(normaliseMedicineName('TELMA-40 Tablet')).toBe('telma 40')
    expect(normaliseMedicineName('Telma 40 MG tab.')).toBe('telma 40mg')
    expect(normaliseMedicineName('Dolo 650 Tablet (Strip of 15)')).toBe('dolo 650')
    expect(normaliseMedicineName('Shelcal 500® 15’s')).toBe('shelcal 500')
    expect(normaliseMedicineName('Ondem 2.5 mg/5ml Syrup')).toBe('ondem 2.5mg 5ml')
  })

  it('matches the same product at the same strength, never a different strength or a different product', () => {
    expect(prescribedMatch({ name: 'Telma 40', generic: '' }, med('a', 'Telma 40mg Tablet'))).toBe(2)
    expect(prescribedMatch({ name: 'Telma 40 Tablet', generic: '' }, med('a', 'telma 40 tablet'))).toBe(3)
    expect(prescribedMatch({ name: 'Telma 40', generic: '' }, med('a', 'Telma 80mg Tablet'))).toBe(0)
    expect(prescribedMatch({ name: 'Telma', generic: '', strength: '80 mg' }, med('a', 'Telma 40 Tablet'))).toBe(0)
    expect(prescribedMatch({ name: 'Telma 40', generic: '' }, med('a', 'Telma H 40 Tablet'))).toBe(0)
  })

  it('accepts a generic with the same salts and strength, only when both state a strength', () => {
    expect(prescribedMatch({ name: 'Brandx 500', generic: 'Metformin' }, med('a', 'Glycomet 500 Tablet', 'Metformin 500mg'))).toBe(1)
    expect(prescribedMatch({ name: 'Brandx', generic: 'Metformin' }, med('a', 'Glycomet 500 Tablet', 'Metformin 500mg'))).toBe(0)
  })

  it('prefers the closest match in stock, and won’t guess a strength the prescription didn’t give', () => {
    const list = [med('out', 'Telma 40 Tablet', '', false), med('in', 'Telma 40mg Tablet')]
    expect(findPrescribed({ name: 'Telma 40', generic: '' }, list)?.id).toBe('in')
    expect(findPrescribed({ name: 'Paracetamol', generic: '' }, [med('p5', 'Paracetamol 500 Tablet'), med('p6', 'Paracetamol 650 Tablet')])).toBeUndefined()
    expect(findPrescribed({ name: 'Unknown', generic: '' }, list)).toBeUndefined()
  })

  it('a KDC+ prescription covers its own items, matched the same way (not the latest prescription’s)', () => {
    const medicines = [med('t', 'Telma 40mg Tablet')]
    const lines = [{ medicineId: 't', qty: 1 }]
    const attached = { source: 'kdc' as const, label: 'x', items: [{ name: 'TELMA 40', generic: 'Telmisartan' }] }
    expect(rxCoverage(lines, medicines, attached, []).covered).toBe(true)
    expect(rxCoverage(lines, medicines, { ...attached, items: [{ name: 'Rosuvas 10', generic: '' }] }, [{ name: 'Telma 40', generic: '' }]).covered).toBe(false)
    // Linked to the catalogue by the doctor: only that medicine counts, as the server checks it.
    const linked = (medicineCode: string) => ({ ...attached, items: [{ name: 'TELMA 40', generic: 'Telmisartan', medicineCode }] })
    expect(rxCoverage(lines, medicines, linked('t'), []).covered).toBe(true)
    expect(rxCoverage(lines, medicines, linked('other'), []).covered).toBe(false)
  })
})

describe('the cart’s per-medicine limit (the server refuses more than 10)', () => {
  beforeEach(() => useCart.getState().clear())
  it('caps adding and setting a quantity', () => {
    useCart.getState().add('m1', 8)
    useCart.getState().add('m1', 5)
    expect(useCart.getState().lines).toEqual([{ medicineId: 'm1', qty: MAX_QTY_PER_ITEM }])
    useCart.getState().setQty('m1', 25)
    expect(useCart.getState().lines[0].qty).toBe(10)
    useCart.getState().add('m2', 40)
    expect(useCart.getState().lines[1].qty).toBe(10)
  })
})

describe('delivery windows on the server’s clock (IST), whatever the phone’s time zone', () => {
  const { openDeliverySlots } = require('../../src/screens/pharmacy') as typeof import('../../src/screens/pharmacy')
  /** An instant given as India's wall-clock time on 23 Nov 2026. */
  const ist = (h: number, m = 0) => new Date(Date.UTC(2026, 10, 23, h, m) - 330 * 60_000)

  it('drops windows that start within the pack lead time', () => {
    expect(openDeliverySlots(ist(12, 59))).toEqual(['Today, 2–5 PM', 'Today, 5–8 PM', 'Tomorrow, 9–12 PM'])
    expect(openDeliverySlots(ist(13, 1))).toEqual(['Today, 5–8 PM', 'Tomorrow, 9–12 PM'])
    expect(openDeliverySlots(ist(16, 1))).toEqual(['Tomorrow, 9–12 PM'])
    // Just after midnight IST (still the previous evening in UTC): today's windows are all open.
    expect(openDeliverySlots(ist(0, 30))).toEqual(['Today, 2–5 PM', 'Today, 5–8 PM', 'Tomorrow, 9–12 PM'])
  })

  it('a longer pack lead (the pharmacy SLA) closes windows earlier, never under the hour', () => {
    expect(openDeliverySlots(ist(12, 30), 2 * 60 * 60_000)).toEqual(['Today, 5–8 PM', 'Tomorrow, 9–12 PM'])
    expect(openDeliverySlots(ist(12, 30), 0)).toEqual(['Today, 2–5 PM', 'Today, 5–8 PM', 'Tomorrow, 9–12 PM'])
  })
})

describe('prescription checks and rejections', () => {
  const { toPharmacyOrder } = require('../../src/services/live/pharmacy') as typeof import('../../src/services/live/pharmacy')
  const api = {
    code: 'KDC-PH-1', status: 'placed', stage: 'Order confirmed', bill: { subtotal: '300.00', memberSaving: 30, deliveryFee: 39, total: 309 },
    paymentMethod: 'online' as const, paymentStatus: 'paid', paidVia: 'UPI', paymentRequired: false, deliverySlot: '26 Nov, 9 AM–12 PM',
    address: null, rxRequired: true, rxVerified: false, rider: null, placedAt: '2026-11-25T08:00:00.000Z', deliveredAt: null, cancellation: null,
    lines: [], itemCount: 0, pharmacy: { code: 'PH-1', name: 'Apollo Pharmacy', locality: 'Jubilee Hills' },
  }

  it('maps the bill, the partner pharmacy and when it was cancelled', () => {
    expect(toPharmacyOrder(api)).toMatchObject({ bill: { subtotal: 300, memberSaving: 30, deliveryFee: 39, total: 309 }, partner: 'Apollo Pharmacy', partnerLocality: 'Jubilee Hills', partnerAssigned: true })
    expect(toPharmacyOrder({ ...api, pharmacy: null })).toMatchObject({ partnerAssigned: false, partner: 'a KDC+ partner pharmacy' })
    const cancelled = toPharmacyOrder({ ...api, status: 'cancelled', stage: 'Cancelled', cancellation: { reason: 'Prescription not valid: unreadable', at: '2026-11-25T09:00:00.000Z', refundAmount: '309.00' } })
    expect(cancelled.cancelledAt).toBeTruthy()
    expect(isRxRejected(cancelled)).toBe(true)
    expect(rxRejectionNote(cancelled.cancelReason)).toBe('unreadable')
    expect(pharmacyRow(cancelled, () => '', 0).when).toBe('Prescription not accepted · ₹309 refund on its way')
  })

  it('an upload waiting for the pharmacist is "Checking prescription"; a KDC+ e-prescription isn’t', () => {
    expect(awaitsRxCheck(toPharmacyOrder(api))).toBe(true)
    // The server's stage as it is; "Checking prescription" only stands in when there's none.
    expect(pharmacyRow(toPharmacyOrder({ ...api, stage: 'Pharmacist checking prescription' }), () => '', 0).status).toBe('Pharmacist checking prescription')
    expect(pharmacyRow(toPharmacyOrder({ ...api, stage: 'Finding a pharmacy', pharmacy: null }), () => '', 0).status).toBe('Finding a pharmacy')
    expect(pharmacyRow({ ...toPharmacyOrder(api), statusLabel: undefined }, () => '', 0).status).toBe('Checking prescription')
    expect(awaitsRxCheck(toPharmacyOrder({ ...api, rxVerified: true }))).toBe(false)
    expect(isRxRejected(toPharmacyOrder({ ...api, status: 'cancelled', cancellation: { reason: 'Changed my mind' } }))).toBe(false)
  })
})
