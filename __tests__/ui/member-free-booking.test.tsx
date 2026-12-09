/**
 * A KDC+ Plus member's consultation is free: the summary says so and books it straight away,
 * without the payment screen. Anyone else still goes on to pay. The server's price is mocked.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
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
jest.doMock('@react-navigation/native', () => ({ useNavigation: () => ({ setOptions: jest.fn() }) }))
let price: Record<string, unknown> | null = null
let priceError = false
jest.doMock('../../src/hooks/useCare', () => ({
  ...jest.requireActual('../../src/hooks/useCare'),
  useConsultPrice: () => price,
  useConsultPriceQuery: () => ({ data: price, fetchStatus: price || priceError ? 'idle' : 'fetching', isError: priceError }),
}))

const { cleanup, nav, render, resetNav, textOf } = require('../../test-utils/harness') as typeof import('../../test-utils/harness')
const { SummaryScreen } = require('../../src/screens/booking') as typeof import('../../src/screens/booking')
const { useBooking } = require('../../src/store/booking') as typeof import('../../src/store/booking')
const { useMembership } = require('../../src/store/membership') as typeof import('../../src/store/membership')
const { useCheckout } = require('../../src/flows/payment') as typeof import('../../src/flows/payment')
const { memberPerks } = require('../../src/services/live/doctors') as typeof import('../../src/services/live/doctors')
const { Button } = require('../../src/components/ui/Button') as typeof import('../../src/components/ui/Button')

const FREE = { fee: 500, platformFee: 0, memberDiscount: 500, discountLabel: 'KDC+ Plus: free consultation', isFollowUp: false, memberFree: true, total: 0, free: true }
const PAID = { fee: 500, platformFee: 49, memberDiscount: 0, discountLabel: null, isFollowUp: false, memberFree: false, total: 549, free: false }

beforeEach(() => {
  resetNav()
  memberPerks.freeConsultations = true
  useBooking.setState({ time: '10:30 AM', mode: 'video' })
})
afterEach(async () => {
  price = null
  priceError = false
  useCheckout.setState({ intent: null })
  await cleanup()
})

const cta = (root: import('react-test-renderer').ReactTestInstance) => root.findAllByType(Button).at(-1)!

describe('Booking summary for a KDC+ Plus member', () => {
  it('shows nothing to pay and books straight away, skipping the payment screen', async () => {
    useMembership.setState({ status: 'active' })
    price = FREE
    const r = await render(<SummaryScreen />)
    const text = textOf(r.root)
    expect(text).toContain('Free with KDC+ Plus')
    expect(text).toContain('Covered by KDC+ Plus')
    expect(text).not.toContain('Proceed to Payment')
    const button = cta(r.root)
    expect(textOf(button)).toContain('Confirm booking')
    await require('react-test-renderer').act(async () => button.props.onClick())
    expect(nav.navigate).toHaveBeenCalledWith('st-payment-processing')
    expect(nav.navigate).not.toHaveBeenCalledWith('payment')
    expect(useCheckout.getState().intent).toMatchObject({ kind: 'consultation', amount: 0 })
  })

  it('waits for the server before booking a member’s consultation', async () => {
    useMembership.setState({ status: 'active' })
    price = null
    const r = await render(<SummaryScreen />)
    const button = cta(r.root)
    expect(textOf(button)).toContain('Checking your plan')
    expect(button.props.disabled).toBe(true)
  })

  it('goes on to the payment screen (which retries the price) when the price can’t be fetched', async () => {
    useMembership.setState({ status: 'active' })
    price = null
    priceError = true
    const r = await render(<SummaryScreen />)
    const button = cta(r.root)
    expect(textOf(button)).toContain('Proceed to Payment')
    expect(button.props.disabled).toBeFalsy()
  })

  it('still takes a payment from a patient without a plan', async () => {
    useMembership.setState({ status: 'none' as never })
    price = PAID
    const r = await render(<SummaryScreen />)
    const button = cta(r.root)
    expect(textOf(button)).toContain('Proceed to Payment')
    await require('react-test-renderer').act(async () => button.props.onClick())
    expect(nav.navigate).toHaveBeenCalledWith('payment')
  })
})
