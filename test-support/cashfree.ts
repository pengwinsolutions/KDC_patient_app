/**
 * Stands in for react-native-cashfree-pg-sdk under Jest (it has no native module there). Checkout
 * "finishes" when a test calls `finish(orderId)` (onVerify) or `fail(error)` (onError) from
 * `doWebPayment`'s implementation; by default `doWebPayment` finishes with the session's order id.
 */
type Callback = { onVerify(orderId: string): void; onError(error: unknown, orderId: string): void }

let callback: Callback | null = null

export const CFPaymentGatewayService = {
  setCallback: jest.fn((cb: Callback) => {
    callback = cb
  }),
  removeCallback: jest.fn(() => {
    callback = null
  }),
  doWebPayment: jest.fn((session: { orderID: string }) => {
    setTimeout(() => callback?.onVerify(session.orderID), 0)
  }),
}

/** The callback the app registered for the checkout that's open (null: none). */
export const registered = () => callback

export class CFErrorResponse {
  constructor(private fields: { code?: string; message?: string } = {}) {}
  getCode() {
    return this.fields.code ?? 'payment_failed'
  }
  getMessage() {
    return this.fields.message ?? 'payment has failed'
  }
  getStatus() {
    return 'FAILED'
  }
}
