/**
 * Live checkout for pharmacy orders and lab bookings: the server creates the purchase, holding the
 * stock or the collection slot, and prices it. Checkout (flows-payment.ts) then pays `Hold.amount`
 * online, or nothing now for cash on delivery / cash to the technician. The server's messages
 * (out of stock, a prescription that doesn't cover an Rx medicine, a slot just taken) are thrown
 * as ServiceError for checkout to show.
 */
import type { PaymentIntent } from '../../flows/payment'
import { toIso, to24h } from '../../domain/schedule'
import { useAddresses } from '../../store/addresses'
import { useCart } from '../../store/cart'
import { useOrders } from '../../store/orders'
import { useUploads } from '../../store/uploads'
import { ServiceError } from '../errors'
import { type ApiLabBooking, toDiagnosticOrder } from './diagnostics'
import type { Hold } from './holds'
import { api } from './http'
import { type ApiPharmacyOrder, toPharmacyOrder } from './pharmacy'
import { isNotServiceable, markNotServiceable, pincodeOf } from './serviceability'

/** The address the patient picked, as the server's id. */
function selectedAddressId(): number {
  const { items, selectedId } = useAddresses.getState()
  const id = Number(items.find((a) => a.id === selectedId)?.id ?? selectedId)
  if (!Number.isInteger(id) || id <= 0) throw new ServiceError('invalid', 'Add a delivery address first.', 'addressId')
  return id
}

/** What covers the cart's prescription medicines: a KDC+ prescription's code, or uploaded files. */
function cartPrescriptions(): { prescriptionCodes?: string[]; prescriptionFileIds?: number[] } {
  const attached = useCart.getState().prescription
  if (!attached) return {}
  if (attached.source === 'kdc') {
    // The code is carried on the cart; older carts only have it at the end of the label ("Dr. … · KDC-RX-…").
    const code = attached.code ?? attached.label.split(' · ').at(-1)?.trim()
    return code ? { prescriptionCodes: [code] } : {}
  }
  // Every finished upload goes with the order (a prescription often spans pages), the attached one first; the server takes 5.
  const done = useUploads.getState().items.filter((u) => u.status === 'done' && u.fileId)
  const first = done.find((u) => u.id === attached.uploadId)
  const ids = [...(first ? [first] : []), ...done.filter((u) => u !== first)].map((u) => u.fileId!)
  return ids.length ? { prescriptionFileIds: [...new Set(ids)].slice(0, 5) } : {}
}

/**
 * The server attaches uploaded files to the order it creates, and refuses a file already used. Once
 * an order holds them they leave the phone's list (no DELETE: they belong to that order now), so a
 * later order, or a retry after a cancelled payment, doesn't send them again and fail with 422.
 */
function forgetSentUploads(fileIds: number[] | undefined) {
  if (!fileIds?.length) return
  const sent = new Set(fileIds)
  const gone = useUploads.getState().items.filter((u) => u.fileId && sent.has(u.fileId))
  useUploads.setState((s) => ({ items: s.items.filter((u) => !gone.includes(u)) }))
  for (const u of gone) useCart.getState().clearPrescriptionIf(u.id)
}

/**
 * `idempotencyKey` (one per purchase attempt, flows-payment.ts) makes a retry after a timeout return
 * the first order instead of placing a second one.
 */
export async function holdPharmacy(intent: Extract<PaymentIntent, { kind: 'pharmacy' }>, online: boolean, idempotencyKey?: string): Promise<Hold> {
  const addressId = selectedAddressId()
  const body = {
    lines: intent.lines.map((l) => ({ medicineCode: l.medicineId, qty: l.qty })),
    addressId,
    slot: intent.slot,
    paymentMethod: online ? 'online' : 'cod',
    ...cartPrescriptions(),
    ...(intent.memberId ? { memberId: Number(intent.memberId) } : {}),
  }
  const order = await (idempotencyKey ? api.post<ApiPharmacyOrder>('patient/pharmacy/orders', body, idempotencyKey) : api.post<ApiPharmacyOrder>('patient/pharmacy/orders', body))
    .catch((e: unknown) => {
      // 422 pincode_not_serviceable: nothing was held and the cart stays; checkout marks this address.
      if (isNotServiceable(e)) {
        const { items } = useAddresses.getState()
        markNotServiceable(pincodeOf(items.find((a) => Number(a.id) === addressId)), e.message)
      }
      throw e
    })
  forgetSentUploads(body.prescriptionFileIds)
  const mapped = toPharmacyOrder(order)
  useOrders.getState().upsertPharmacy(mapped)
  return {
    purposeCode: order.code,
    amount: mapped.amount,
    online: online && order.paymentRequired,
    screen: 'order-tracking',
    params: { id: order.code },
    sync: ['orders'],
  }
}

/** `idempotencyKey`: as for holdPharmacy, a retry returns the first booking instead of holding a second slot. */
export async function holdDiagnostic(intent: Extract<PaymentIntent, { kind: 'diagnostic' }>, online: boolean, idempotencyKey?: string): Promise<Hold> {
  const home = intent.method === 'Home Collection'
  const body = {
    testCodes: [intent.testId],
    labCode: intent.labId,
    method: home ? 'home_collection' : 'lab_visit',
    date: toIso(intent.date),
    window: to24h(intent.time),
    ...(home ? { addressId: selectedAddressId() } : {}),
    paymentType: online ? 'online' : 'cash',
    ...(intent.memberId ? { memberIds: [Number(intent.memberId)] } : {}),
  }
  const booking = await (idempotencyKey ? api.post<ApiLabBooking>('patient/diagnostics/bookings', body, idempotencyKey) : api.post<ApiLabBooking>('patient/diagnostics/bookings', body))
  const mapped = toDiagnosticOrder(booking)
  useOrders.getState().upsertDiagnostic(mapped)
  useOrders.setState({ lastDiagnosticId: mapped.id })
  return {
    purposeCode: booking.code,
    amount: mapped.amount,
    online: online && booking.paymentRequired,
    screen: 'diagnostic-confirm',
    sync: ['orders'],
  }
}
