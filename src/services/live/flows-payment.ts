/**
 * Live checkout. The server decides: the purchase is created first (it holds the slot or the stock
 * and prices it), then paid through Cashfree checkout, then the stores reload from the server.
 * The amount charged is the hold's own total, never the app's bill.
 *
 * The hold is kept with the payment in flight (flows/payment.ts → useCheckout), so retrying after a
 * cancelled or failed Checkout pays the same purchase instead of holding a second one.
 */
import type { PaymentIntent, PaymentOutcome } from '../../flows/payment'
import { CASH_ON_DELIVERY, usePayments } from '../../store/payments'
import { cashAllowed } from '../../store/appConfig'
import { ServiceError } from '../errors'
import { paidLater, payFor, REFUNDED } from './checkout'
import type { Hold } from './holds'
import { buyHold } from './membership'
import { syncOne } from './sync'
import { isNotServiceable } from './serviceability'

/** Membership: POST /patient/membership {planCode} (or the hold already waiting for that plan). */
export async function holdMembership(intent: Extract<PaymentIntent, { kind: 'membership' }>, idempotencyKey?: string): Promise<Hold> {
  const held = await buyHold(intent.planId, idempotencyKey)
  return { purposeCode: held.code, amount: held.total, online: true, screen: 'membership-success', sync: ['membership'] }
}

/** Whether the patient chose to pay now (Cashfree) rather than at the door. */
/** Cash (on delivery, at collection) only while the admin allows it; otherwise online. */
export const paysOnline = () => usePayments.getState().selectedMethodId !== CASH_ON_DELIVERY.id || !cashAllowed()

/** What identifies one purchase: the same intent and way of paying reuses its hold. */
export function purchaseKey(intent: PaymentIntent, online: boolean): string {
  switch (intent.kind) {
    case 'consultation':
      return JSON.stringify(['c', intent.doctorId, intent.mode, intent.date, intent.time, intent.patientLabel])
    case 'diagnostic':
      return JSON.stringify(['d', intent.testId, intent.labId, intent.method, intent.date, intent.time, intent.address, online, intent.memberId ?? null])
    case 'pharmacy':
      return JSON.stringify(['p', intent.lines.map((l) => [l.medicineId, l.qty]), intent.address, intent.slot, online, intent.memberId ?? null])
    case 'membership':
      return JSON.stringify(['m', intent.planId])
  }
}

/**
 * `idempotencyKey` is sent on the create call where the server takes one (pharmacy orders, lab
 * bookings, membership), so a retry after a timeout returns the first purchase, not a second.
 */
export function createHold(intent: PaymentIntent, online: boolean, idempotencyKey?: string): Promise<Hold> {
  switch (intent.kind) {
    case 'consultation':
      return (require('./flows-care') as { holdConsultation: (i: typeof intent) => Promise<Hold> }).holdConsultation(intent)
    case 'diagnostic':
      return (require('./flows-commerce') as { holdDiagnostic: (i: typeof intent, online: boolean, key?: string) => Promise<Hold> }).holdDiagnostic(intent, online, idempotencyKey)
    case 'pharmacy':
      return (require('./flows-commerce') as { holdPharmacy: (i: typeof intent, online: boolean, key?: string) => Promise<Hold> }).holdPharmacy(intent, online, idempotencyKey)
    case 'membership':
      return holdMembership(intent, idempotencyKey)
  }
}

export interface Inflight {
  key: string
  hold: Hold
  /** One per purchase, so retries return the same payment and Cashfree order. */
  idempotencyKey: string
}

let serial = 0
const newKey = (prefix = 'pay') => `${prefix}-${Date.now().toString(36)}-${(serial++).toString(36)}-${Math.random().toString(36).slice(2, 10)}`

/**
 * The Idempotency-Key of a create call whose answer never arrived (timeout, offline, 5xx): the
 * server may have created the purchase, so a retry of the same purchase (same purchaseKey) sends
 * the same key and gets that one back. Dropped once a hold is created or the server answered
 * (nothing was stored then); a different purchase gets a new key. Kept for HOLD_KEY_REUSE_MS only,
 * so a retry much later isn't answered with a long-lapsed purchase.
 */
let unanswered: { key: string; idempotencyKey: string; at: number } | null = null
const HOLD_KEY_REUSE_MS = 10 * 60_000

/** One key per purchase attempt: the unanswered attempt's key for the same purchase, else a new one. */
export function holdKeyFor(key: string, now = Date.now()): string {
  if (unanswered?.key === key && now - unanswered.at < HOLD_KEY_REUSE_MS) return unanswered.idempotencyKey
  unanswered = { key, idempotencyKey: newKey('hold'), at: now }
  return unanswered.idempotencyKey
}

/** Forgets the unanswered create (a hold was made, the server answered, or tests). */
export function resetHoldKeys() {
  unanswered = null
}

const LAPSED = 'This booking’s hold has expired, so nothing was charged. Please choose again.'

/** The purchase was paid after the app stopped waiting: finish it like a payment that just went through. */
export async function confirmIfPaid(inflight: Inflight | null, keep: (f: Inflight | null) => void): Promise<PaymentOutcome | null> {
  if (!inflight?.hold.online) return null
  const state = await paidLater(inflight.hold.purposeCode, inflight.idempotencyKey)
  if (state === 'refunded') {
    // Money was taken but the purchase couldn't complete: it's being refunded. Say so, and start over next time.
    keep(null)
    await syncOne('payments').catch(() => undefined)
    return { ok: false, reason: REFUNDED, refunded: true }
  }
  if (state !== 'paid') return null
  keep(null)
  await syncOne(...inflight.hold.sync, 'payments', 'membership').catch(() => undefined)
  return { ok: true, screen: inflight.hold.screen, params: inflight.hold.params }
}

/**
 * The patient changed the purchase (address, slot, way of paying…) after a payment that didn't go
 * through: the earlier hold is cancelled so it stops holding the slot or stock, doesn't count toward
 * the server's limit of open holds, and can't be paid as well. Left alone if it was paid meanwhile
 * (it is then a real purchase) and for a membership (the server reuses that hold). Best effort.
 */
export async function releaseHold(old: Inflight): Promise<void> {
  if (!old.hold.online) return
  const kind = (JSON.parse(old.key) as unknown[])[0]
  if (kind === 'm') return
  if ((await paidLater(old.hold.purposeCode, old.idempotencyKey).catch(() => null)) === 'paid') return
  const reason = 'Changed before paying'
  try {
    if (kind === 'c') await (require('./appointments') as typeof import('./appointments')).cancelAppointment(old.hold.purposeCode, reason)
    else if (kind === 'd') await (require('./diagnostics') as typeof import('./diagnostics')).cancelLabBooking(old.hold.purposeCode, reason)
    else if (kind === 'p') await (require('./pharmacy') as typeof import('./pharmacy')).cancelPharmacyOrder(old.hold.purposeCode, reason)
  } catch {
    // Already lapsed or cancelled: nothing left to release. The server also releases unpaid holds itself.
  }
}

/**
 * Runs the live checkout for `intent`. `inflight` is the hold from an earlier attempt at this
 * purchase (if any); `keep` stores the current one (null once it's done or gone).
 */
export async function runLivePayment(
  intent: PaymentIntent,
  inflight: Inflight | null,
  keep: (f: Inflight | null) => void,
): Promise<PaymentOutcome> {
  // Cash is collected at home only: a lab visit is paid online (the server refuses cash for it).
  const online = intent.kind === 'membership' || intent.kind === 'consultation' || (intent.kind === 'diagnostic' && intent.method !== 'Home Collection') ? true : paysOnline()
  const key = purchaseKey(intent, online)
  let current = inflight?.key === key ? inflight : null
  if (inflight && !current) {
    await releaseHold(inflight)
    keep(null)
  }
  try {
    if (!current) {
      const holdKey = holdKeyFor(key)
      try {
        current = { key, hold: await createHold(intent, online, holdKey), idempotencyKey: newKey() }
      } catch (e) {
        // Only an unanswered call may have created something; any answer from the server means it didn't.
        if (!(e instanceof ServiceError && e.code === 'unavailable')) resetHoldKeys()
        throw e
      }
      resetHoldKeys()
      keep(current)
    }
    const { hold } = current
    if (hold.online) {
      const paid = await payFor(hold.purposeCode, current.idempotencyKey)
      if (paid.status === 'cancelled') return { ok: false, reason: 'Payment cancelled. Nothing was charged.', cancelled: true }
      if (paid.status === 'failed') return { ok: false, reason: paid.reason }
      if (paid.status === 'refunded') {
        // This hold is spent: a retry needs a fresh one (and a fresh choice, e.g. another slot).
        keep(null)
        await syncOne('payments').catch(() => undefined)
        return { ok: false, reason: paid.reason, refunded: true }
      }
      if (paid.status === 'pending') {
        return { ok: false, reason: 'Your bank hasn’t confirmed the payment yet. If money was taken, the booking confirms itself or the amount is refunded.', pending: true }
      }
    }
    keep(null)
    await syncOne(...hold.sync, 'payments', 'membership').catch(() => undefined)
    return { ok: true, screen: hold.screen, params: hold.params }
  } catch (e) {
    if (e instanceof ServiceError && e.code === 'conflict' && current) {
      // The hold lapsed (or the purchase changed on the server): start over next time.
      keep(null)
      return { ok: false, reason: e.message.includes('hold') || e.message.includes('expired') ? LAPSED : e.message }
    }
    if (isNotServiceable(e)) return { ok: false, reason: e.message, notServiceable: true }
    // 422 on `slot`: the window started, or starts too soon to pack, while the patient was paying. Nothing was held.
    if (e instanceof ServiceError && e.code === 'invalid' && e.field === 'slot') return { ok: false, reason: e.message, slotGone: true }
    // The purchase was never created (the server said why): nothing was charged, and it isn't a payment failure.
    if (!current && e instanceof ServiceError && (e.code === 'invalid' || e.code === 'conflict')) return { ok: false, reason: e.message, notPlaced: true }
    return { ok: false, reason: e instanceof ServiceError ? e.message : 'The payment didn’t go through. Please try again.' }
  }
}

/* ------------------------------------------------------ Pay now (holds) */

/** One Idempotency-Key per unpaid purchase, so tapping "Pay now" again returns the same payment. */
const payNowKeys = new Map<string, string>()

export type PayNowOutcome = { ok: true } | { ok: false; reason: string; cancelled?: boolean; pending?: boolean; lapsed?: boolean }

/**
 * "Complete payment" for an order or lab booking the server is still holding (pending_payment):
 * pays that purchase through Cashfree checkout, then reloads `sync`.
 */
export async function payPending(purposeCode: string, sync: string[]): Promise<PayNowOutcome> {
  let key = payNowKeys.get(purposeCode)
  if (!key) {
    key = newKey()
    payNowKeys.set(purposeCode, key)
  }
  const reload = () => syncOne(...sync, 'payments').catch(() => undefined)
  try {
    const paid = await payFor(purposeCode, key)
    if (paid.status === 'cancelled') return { ok: false, reason: 'Payment cancelled. Nothing was charged.', cancelled: true }
    if (paid.status === 'failed') return { ok: false, reason: paid.reason }
    if (paid.status === 'pending') return { ok: false, reason: 'Your bank hasn’t confirmed the payment yet. If money was taken, the order confirms itself or the amount is refunded.', pending: true }
    payNowKeys.delete(purposeCode)
    await reload()
    if (paid.status === 'refunded') return { ok: false, reason: paid.reason, lapsed: true }
    return { ok: true }
  } catch (e) {
    if (e instanceof ServiceError && e.code === 'conflict') {
      payNowKeys.delete(purposeCode)
      await reload()
      return { ok: false, reason: e.message || LAPSED, lapsed: true }
    }
    return { ok: false, reason: e instanceof ServiceError ? e.message : 'The payment didn’t go through. Please try again.' }
  }
}
