/**
 * Live checkout outcomes: what a Cashfree checkout error means (a dropped connection is not a
 * cancel), a paid-but-refunded purchase is never shown as success, and a lapsed hold is final.
 */
import { sdkOutcome } from '../../src/services/live/checkout'

type Sdk = typeof import('../../test-support/cashfree')

describe('what the Cashfree checkout error means', () => {
  it('a closed or abandoned checkout is a cancel', () => {
    expect(sdkOutcome({ code: 'action_cancelled', message: 'payment has been cancelled' })).toBe('cancelled')
    expect(sdkOutcome({ getCode: () => 'user_dropped', getMessage: () => 'User dropped the payment' })).toBe('cancelled')
    expect(sdkOutcome({ code: 'payment_failed', message: 'Checkout closed by the user' })).toBe('cancelled')
  })

  it('a lost connection or a timeout is a network error, not a cancel', () => {
    expect(sdkOutcome({ code: 'network_error', message: 'No internet connection' })).toBe('network')
    expect(sdkOutcome({ getCode: () => 'request_timeout', getMessage: () => 'The request timed out' })).toBe('network')
  })

  it('anything else is a failed payment', () => {
    expect(sdkOutcome({ code: 'payment_failed', message: 'Card declined' })).toBe('error')
    expect(sdkOutcome({})).toBe('error')
    expect(sdkOutcome(null)).toBe('error')
  })
})

describe('the server’s view after paying', () => {
  beforeEach(() => jest.resetModules())

  /** `fail`: checkout returns through onError with that error; otherwise through onVerify. */
  const load = (views: object[], fail?: unknown) => {
    const get = jest.fn()
    views.forEach((v) => get.mockResolvedValueOnce({ code: 'KDC-PT-1', amount: 500, failureReason: null, ...v }))
    jest.doMock('../../src/services/live/http', () => ({
      api: { get, post: jest.fn(async () => ({})) },
      request: jest.fn(async () => ({ code: 'KDC-PT-1', amount: 500, status: 'created', failureReason: null, checkout: { provider: 'cashfree', environment: 'sandbox', orderId: 'KDC-PT-1', paymentSessionId: 'session_1', amount: 500, currency: 'INR', name: 'KDC+', description: 'Visit' } })),
    }))
    const sdk = require('react-native-cashfree-pg-sdk') as Sdk
    sdk.CFPaymentGatewayService.doWebPayment.mockImplementation((session: { orderID: string }) => {
      setTimeout(() => (fail === undefined ? sdk.registered()?.onVerify(session.orderID) : sdk.registered()?.onError(fail, session.orderID)), 0)
    })
    /* eslint-disable-next-line @typescript-eslint/no-require-imports */
    return require('../../src/services/live/checkout') as typeof import('../../src/services/live/checkout')
  }

  it('paid and fulfilled is success; the server verifies the order, and the callback is removed', async () => {
    const { payFor } = load([{ status: 'paid', fulfilment: 'fulfilled' }])
    await expect(payFor('KDC-AP-1', 'k')).resolves.toEqual({ status: 'paid' })
    const sdk = require('react-native-cashfree-pg-sdk') as Sdk
    const session = sdk.CFPaymentGatewayService.doWebPayment.mock.calls.at(-1)![0] as { payment_session_id: string; orderID: string; environment: string }
    expect(session).toMatchObject({ payment_session_id: 'session_1', orderID: 'KDC-PT-1', environment: 'SANDBOX' })
    const http = require('../../src/services/live/http') as { api: { post: jest.Mock } }
    expect(http.api.post).toHaveBeenCalledWith('patient/payments/KDC-PT-1/verify', { orderId: 'KDC-PT-1' })
    expect(sdk.registered()).toBeNull()
  })

  it('paid but refunded (slot taken) says refunded, with the reason', async () => {
    const { payFor, REFUNDED } = load([{ status: 'paid', fulfilment: 'refunded', failureReason: 'That slot was just taken.' }])
    await expect(payFor('KDC-AP-1', 'k')).resolves.toEqual({ status: 'refunded', reason: `That slot was just taken. ${REFUNDED}` })
  })

  it('a lapsed hold fails at once, saying nothing was charged', async () => {
    const { payFor, LAPSED } = load([{ status: 'cancelled' }])
    await expect(payFor('KDC-AP-1', 'k')).resolves.toEqual({ status: 'failed', reason: LAPSED })
  })

  it('a "cancel" after the money went through (Back from a UPI app) is a success', async () => {
    const { payFor } = load([{ status: 'paid', fulfilment: 'fulfilled' }], { code: 'action_cancelled', message: 'payment has been cancelled' })
    await expect(payFor('KDC-AP-1', 'k')).resolves.toEqual({ status: 'paid' })
  })

  it('a real cancel stays a cancel', async () => {
    const { payFor } = load([{ status: 'created' }], { code: 'action_cancelled', message: 'payment has been cancelled' })
    await expect(payFor('KDC-AP-1', 'k')).resolves.toEqual({ status: 'cancelled' })
    expect((require('react-native-cashfree-pg-sdk') as Sdk).registered()).toBeNull()
  })

  it('a dropped connection is reported as such, not as a cancel', async () => {
    jest.useFakeTimers()
    const { payFor, NETWORK_DROPPED } = load(Array(6).fill({ status: 'created' }), { code: 'network_error', message: 'Network error' })
    const done = payFor('KDC-AP-1', 'k')
    await jest.runAllTimersAsync()
    await expect(done).resolves.toEqual({ status: 'failed', reason: NETWORK_DROPPED })
    jest.useRealTimers()
  })

  it('a failed payment asks the server first, then reports Cashfree’s reason', async () => {
    jest.useFakeTimers()
    const { payFor } = load(Array(6).fill({ status: 'created' }), { code: 'payment_failed', message: 'Card declined' })
    const done = payFor('KDC-AP-1', 'k')
    await jest.runAllTimersAsync()
    await expect(done).resolves.toEqual({ status: 'failed', reason: 'Card declined' })
    jest.useRealTimers()
  })

  it('finds a payment confirmed after the app stopped waiting, without opening Checkout again', async () => {
    const mod = load([])
    const http = require('../../src/services/live/http') as { request: jest.Mock }
    http.request.mockResolvedValueOnce({ code: 'KDC-PT-1', amount: 500, status: 'paid', fulfilment: 'fulfilled', failureReason: null })
    await expect(mod.paidLater('KDC-AP-1', 'k')).resolves.toBe('paid')
    expect(http.request).toHaveBeenLastCalledWith('POST', 'patient/payments', { purposeCode: 'KDC-AP-1' }, { headers: { 'Idempotency-Key': 'k' } })
    expect((require('react-native-cashfree-pg-sdk') as Sdk).CFPaymentGatewayService.doWebPayment).not.toHaveBeenCalled()
    http.request.mockResolvedValueOnce({ code: 'KDC-PT-1', amount: 500, status: 'created', failureReason: null })
    await expect(mod.paidLater('KDC-AP-1', 'k')).resolves.toBeNull()
    http.request.mockRejectedValueOnce(new Error('offline'))
    await expect(mod.paidLater('KDC-AP-1', 'k')).resolves.toBeNull()
  })
})
