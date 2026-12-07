/**
 * Paying for a purchase the server is holding: POST /patient/payments creates (or returns) its
 * Cashfree order and payment session, Cashfree checkout takes the payment in its own screen (UPI,
 * cards, net banking, wallets; card details never touch KDC+), and POST /patient/payments/:code/verify
 * has the server ask Cashfree for the order's payments. Only the server's answer marks it paid.
 */
import { CFEnvironment, CFSession } from 'cashfree-pg-api-contract'
import { CFPaymentGatewayService } from 'react-native-cashfree-pg-sdk'
import { ServiceError } from '../errors'
import { api, request } from './http'

interface CheckoutFields {
  provider: 'cashfree' | string
  environment: 'sandbox' | 'production' | string
  /** The Cashfree order_id (the payment code). */
  orderId: string
  /** What the Cashfree SDK opens. */
  paymentSessionId: string
  /** Rupees. */
  amount: number
  currency: string
  name: string
  description: string
}

interface PaymentView {
  code: string
  amount: number
  status: 'created' | 'pending' | 'paid' | 'failed' | 'cancelled' | 'refunded' | 'partially_refunded' | string
  /** After payment: fulfilled (the purchase went through) or refunded (it couldn't, e.g. the slot was taken). */
  fulfilment?: 'pending' | 'fulfilled' | 'refunded' | null
  failureReason: string | null
  /** Null when there is nothing to open (already paid, etc.). */
  checkout?: CheckoutFields | null
}

export type PayResult =
  | { status: 'paid' }
  | { status: 'cancelled' }
  | { status: 'failed'; reason: string }
  /** Paid, but the purchase couldn't be completed, so the server refunded it. */
  | { status: 'refunded'; reason: string }
  /** Cashfree hasn't said yet (e.g. a UPI collect request not approved): the server keeps checking. */
  | { status: 'pending' }

const POLLS = 6
const POLL_MS = 2000
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** A Cashfree checkout error: the SDK's CFErrorResponse, or a plain object with the same fields. */
type SdkError = { getCode?: () => string; getMessage?: () => string; code?: unknown; message?: unknown }

const errCode = (e: unknown) => {
  const err = e as SdkError | null
  return String((typeof err?.getCode === 'function' ? err.getCode() : err?.code) ?? '')
}
const errMessage = (e: unknown) => {
  const err = e as SdkError | null
  return String((typeof err?.getMessage === 'function' ? err.getMessage() : err?.message) ?? '')
}

/**
 * What a Cashfree checkout error means. The patient closing checkout (`action_cancelled`,
 * `user_dropped`…) is a cancel; a lost connection or a timeout is not, so people whose connection
 * dropped mid-payment aren't told they cancelled it. Anything else is a failed payment.
 */
export function sdkOutcome(e: unknown): 'cancelled' | 'network' | 'error' {
  const text = `${errCode(e)} ${errMessage(e)}`.toLowerCase()
  if (text.includes('cancel') || text.includes('user_dropped') || text.includes('dropped by user')) return 'cancelled'
  if (/network|internet|timed? ?out|connection|offline/.test(text)) return 'network'
  if (text.includes('dropped') || text.includes('closed') || text.includes('back_pressed')) return 'cancelled'
  return 'error'
}

export const NETWORK_DROPPED = 'Your connection dropped during the payment. If any money was taken, it confirms itself or is refunded automatically. Please check your connection and try again.'
export const REFUNDED = 'We couldn’t complete this purchase, so the full amount is being refunded to your payment method (usually 5–7 working days).'
export const LAPSED = 'The hold on this purchase expired before the payment, so nothing was charged. Please choose again.'

function sdkReason(e: unknown): string {
  return errMessage(e).trim() || 'The payment didn’t go through.'
}

/**
 * Opens Cashfree checkout for `c` and settles when it returns: with the order id on onVerify
 * (checkout finished, which doesn't mean paid), or rejects with the error on onError (failed or
 * closed). The callback is registered only for this checkout and always removed afterwards.
 */
/** Longest wait for checkout to report back. A UPI app that killed the activity may never call back; the server's view then decides. */
export const CHECKOUT_TIMEOUT_MS = 10 * 60_000
const CHECKOUT_TIMEOUT = 'checkout_timeout'

function openCheckout(c: CheckoutFields, timeoutMs = CHECKOUT_TIMEOUT_MS): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return new Promise<string>((resolve, reject) => {
    timer = setTimeout(() => reject({ code: CHECKOUT_TIMEOUT, message: 'The payment screen didn’t report back.' }), timeoutMs)
    CFPaymentGatewayService.removeCallback()
    CFPaymentGatewayService.setCallback({
      onVerify: (orderId: string) => resolve(orderId || c.orderId),
      onError: (error: unknown) => reject(error),
    })
    try {
      const env = c.environment === 'production' ? CFEnvironment.PRODUCTION : CFEnvironment.SANDBOX
      CFPaymentGatewayService.doWebPayment(new CFSession(c.paymentSessionId, c.orderId, env))
    } catch (e) {
      reject({ code: 'checkout_failed', message: (e as Error)?.message || 'Couldn’t open the payment screen.' })
    }
  }).finally(() => {
    clearTimeout(timer)
    CFPaymentGatewayService.removeCallback()
  })
}

async function poll(code: string): Promise<PayResult> {
  for (let i = 0; i < POLLS; i++) {
    const v = await api.get<PaymentView>(`patient/payments/${code}`)
    // Money taken but the purchase failed (slot gone, out of stock): say so, never "success".
    if (v.fulfilment === 'refunded') return { status: 'refunded', reason: v.failureReason ? `${v.failureReason} ${REFUNDED}` : REFUNDED }
    // Paid and completed; or paid and still completing (the server finishes it), which isn't worth waiting on.
    if (v.status === 'paid' && (v.fulfilment !== 'pending' || i === POLLS - 1)) return { status: 'paid' }
    if (v.status === 'failed') return { status: 'failed', reason: v.failureReason ?? 'The payment didn’t go through.' }
    if (v.status === 'cancelled') return { status: 'failed', reason: LAPSED }
    await sleep(POLL_MS)
  }
  return { status: 'pending' }
}

/**
 * Whether the held purchase was paid after all (a late UPI or bank confirmation, after the app
 * stopped waiting). Asks for the same payment again (same idempotency key: nothing new is
 * created or charged, and Checkout isn't opened).
 */
export async function paidLater(purposeCode: string, idempotencyKey: string): Promise<'paid' | 'refunded' | null> {
  const v = await request<PaymentView>('POST', 'patient/payments', { purposeCode }, { headers: { 'Idempotency-Key': idempotencyKey } }).catch(() => null)
  if (!v) return null
  if (v.fulfilment === 'refunded') return 'refunded'
  return v.status === 'paid' && v.fulfilment !== 'pending' ? 'paid' : null
}

/**
 * Pays the held purchase `purposeCode` through Cashfree checkout. `idempotencyKey` stays the same
 * across retries of one purchase, so asking again returns the same payment and order.
 */
export async function payFor(purposeCode: string, idempotencyKey: string): Promise<PayResult> {
  const payment = await request<PaymentView>('POST', 'patient/payments', { purposeCode }, { headers: { 'Idempotency-Key': idempotencyKey } })
  if (payment.status === 'paid') return { status: 'paid' }
  const c = payment.checkout
  if (!c) return poll(payment.code)
  let orderId: string
  try {
    orderId = await openCheckout(c)
  } catch (e) {
    // Checkout never reported back: the server knows whether it was paid (pending while the bank decides).
    if (errCode(e) === CHECKOUT_TIMEOUT) return poll(payment.code)
    const outcome = sdkOutcome(e)
    if (outcome === 'cancelled') {
      // UPI apps often report "cancelled" when the patient comes back with Back after paying:
      // one quick look at the server, so a payment that went through is never shown as cancelled.
      const v = await api.get<PaymentView>(`patient/payments/${payment.code}`).catch(() => null)
      if (v?.fulfilment === 'refunded') return { status: 'refunded', reason: v.failureReason ? `${v.failureReason} ${REFUNDED}` : REFUNDED }
      if (v?.status === 'paid') return v.fulfilment === 'pending' ? poll(payment.code) : { status: 'paid' }
      return { status: 'cancelled' }
    }
    // A failed attempt: one quick look at the server (it may already have a success). No long wait
    // here — it left the patient on "Confirming…" with Back blocked for ~12s after closing Checkout;
    // the failed screen keeps checking quietly and moves on if a late success arrives.
    const v = await api.get<PaymentView>(`patient/payments/${payment.code}`).catch(() => null)
    if (v?.fulfilment === 'refunded') return { status: 'refunded', reason: v.failureReason ? `${v.failureReason} ${REFUNDED}` : REFUNDED }
    if (v?.status === 'paid') return v.fulfilment === 'pending' ? poll(payment.code) : { status: 'paid' }
    return { status: 'failed', reason: outcome === 'network' ? NETWORK_DROPPED : sdkReason(e) }
  }
  try {
    await api.post(`patient/payments/${payment.code}/verify`, { orderId })
  } catch (e) {
    // The server couldn't confirm it with Cashfree yet: its own view decides.
    if (e instanceof ServiceError && e.code === 'session_ended') throw e
  }
  return poll(payment.code)
}
