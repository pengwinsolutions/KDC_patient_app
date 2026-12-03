/**
 * Live builds never show the prototype's demo data: every store starts empty (until the
 * server's data loads), the membership plans and rates are the server's or none, and the
 * spend summary is zero until the server's loads, never the demo baselines.
 */
export {}

jest.doMock('../../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'https://api.kdcplus.com/api/v1', timeoutMs: 2000 },
  LIVE: true,
}))

const { useAddresses } = require('../../src/store/addresses') as typeof import('../../src/store/addresses')
const { useAppointments } = require('../../src/store/appointments') as typeof import('../../src/store/appointments')
const { useCart } = require('../../src/store/cart') as typeof import('../../src/store/cart')
const { useCatalog } = require('../../src/store/catalog') as typeof import('../../src/store/catalog')
const { useFamily } = require('../../src/store/family') as typeof import('../../src/store/family')
const { useMembership } = require('../../src/store/membership') as typeof import('../../src/store/membership')
const { useNotifications, notificationFeed } = require('../../src/store/notifications') as typeof import('../../src/store/notifications')
const { useOrders } = require('../../src/store/orders') as typeof import('../../src/store/orders')
const { usePayments, spendSummary } = require('../../src/store/payments') as typeof import('../../src/store/payments')
const { useProfile, NO_PROFILE } = require('../../src/store/profile') as typeof import('../../src/store/profile')
const { useRecords, timelineEvents } = require('../../src/store/records') as typeof import('../../src/store/records')
const membershipPlans = require('../../src/mock-data/membership') as typeof import('../../src/mock-data/membership')
const { wouldSave, rateFor } = require('../../src/domain/pricing') as typeof import('../../src/domain/pricing')

describe('live: stores start empty', () => {
  it('has no demo patient, family, addresses, appointments, orders, cart, payments or notifications', () => {
    expect(useProfile.getState().profile).toEqual(NO_PROFILE)
    expect(useFamily.getState().members).toEqual([])
    expect(useAddresses.getState().items).toEqual([])
    expect(useAppointments.getState().items).toEqual([])
    expect(useOrders.getState().pharmacy).toEqual([])
    expect(useOrders.getState().diagnostics).toEqual([])
    expect(useCart.getState().lines).toEqual([])
    expect(useCart.getState().prescription).toBeNull()
    expect(usePayments.getState().methods).toEqual([])
    expect(usePayments.getState().ledger).toEqual([])
    expect(notificationFeed(useNotifications.getState().added, [])).toEqual([])
    expect(timelineEvents(useRecords.getState().added)).toEqual([])
  })

  it('has an empty catalogue (no demo doctors, medicines, tests, labs or reports)', () => {
    const c = useCatalog.getState()
    for (const key of ['doctors', 'specialties', 'clinics', 'medicines', 'pharmacyCategories', 'labTests', 'testCategories', 'labs', 'labReports', 'prescriptionHistory'] as const) {
      expect(c[key]).toEqual([])
    }
  })

  it('has no membership, plan or demo savings', () => {
    const m = useMembership.getState()
    expect(m.status).toBe('none')
    expect(m.plans).toEqual([])
    expect(m.ledger).toEqual([])
    expect(m.pickedPlanId).toBe('')
  })

  it('offers no plans or rates until the server’s load (never the demo’s 25%)', () => {
    expect(membershipPlans.plans).toEqual([])
    expect(membershipPlans.planById('annual')).toEqual(membershipPlans.NO_PLAN)
    expect(membershipPlans.planConfig.headlineDiscount).toBe(0)
    expect(membershipPlans.planConfig.discount).toEqual({ consultations: 0, pharmacy: 0, diagnostics: 0 })
    expect(wouldSave(1000, 'pharmacy')).toBe(0)
    expect(rateFor({ status: 'active', planId: 'annual' }, 'pharmacy')).toBe(0)
  })

  it('shows zero spend until the server’s summary loads, not the demo baselines', () => {
    expect(spendSummary([], null)).toEqual({ consultations: 0, pharmacy: 0, diagnostics: 0 })
    expect(spendSummary([], { consultations: 500, pharmacy: 20, diagnostics: 0, membership: 0, total: 520 })).toEqual({ consultations: 500, pharmacy: 20, diagnostics: 0 })
  })

  it('reset (sign-out) keeps them empty', () => {
    useMembership.getState().reset()
    usePayments.getState().reset()
    expect(useMembership.getState().plans).toEqual([])
    expect(usePayments.getState().ledger).toEqual([])
  })
})
