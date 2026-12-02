/**
 * What a lab booking costs, as the server prices it (diagnostics bookings.service): the lab's own
 * price for the test, less Settings → labVisitDiscount for a lab visit (never below zero), plus
 * Settings → homeCollectionFee for a home collection. The KDC+ Plus rate applies to `base` only;
 * the home-collection fee is added after it, like the server. Demo: the proportional demo price.
 */
import type { Lab, LabTest } from '../types'
import { LIVE } from '../services/config'
import { careRules } from '../services/live/doctors'
import { labPriceFor } from './catalogue'
import { labTestPrice } from './pricing'

export type CollectionMethod = 'Home Collection' | 'Lab Visit'

export function labBookingPrice(test: LabTest, lab: Lab, method: CollectionMethod): { base: number; homeFee: number } {
  if (!LIVE) return { base: labTestPrice(test.price, lab.price) - (method === 'Lab Visit' ? 50 : 0), homeFee: 0 }
  const subtotal = lab.id ? labPriceFor(test, lab) : test.price
  const visit = method === 'Lab Visit' ? Math.min(careRules.labVisitDiscount, subtotal) : 0
  return { base: Math.max(0, subtotal - visit), homeFee: method === 'Home Collection' ? careRules.homeCollectionFee : 0 }
}

/** The lab-visit saving and home-collection fee to show on the method choice. */
export const labVisitSaving = () => (LIVE ? careRules.labVisitDiscount : 50)
export const homeCollectionFee = () => (LIVE ? careRules.homeCollectionFee : 0)
