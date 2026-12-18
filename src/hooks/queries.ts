import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { services } from '../services'
import type { BannerPlacement } from '../services/content'
import type { DoctorQuery } from '../domain/doctorSearch'
import type { MedicineQuery, TestQuery } from '../domain/catalogue'
import { LIVE } from '../services/config'
import { useProfile } from '../store/profile'
import { loadMedicine, searchMedicines as liveSearchMedicines } from '../services/live/pharmacy'
import { loadLabSlots, loadLabsFor, loadTest, searchTests as liveSearchTests } from '../services/live/diagnostics'

export const SEARCH_DEBOUNCE_MS = 300

/** `value`, once it has stopped changing for `ms` (live only; demo searches are local and instant). */
export function useDebounced<T>(value: T, ms = SEARCH_DEBOUNCE_MS): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    if (!LIVE) return setSettled(value)
    const t = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return LIVE ? settled : value
}

/** Demo: the bundled directory. Live: GET /public/doctors (results merge into the catalogue). */
export const useDoctorSearch = (query: DoctorQuery, enabled = true) =>
  useQuery({
    // The patient's place ranks the results (nearby first): a move refetches.
    queryKey: ['doctors', query, useProfile((s) => s.profile.city), useProfile((s) => s.profile.state), useProfile((s) => s.profile.area)],
    queryFn: () =>
      LIVE
        ? (require('../services/live/doctors') as typeof import('../services/live/doctors')).searchDoctors(query)
        : services.doctors.search(query),
    placeholderData: keepPreviousData,
    enabled,
  })

/** Typing settles for SEARCH_DEBOUNCE_MS before a search runs (one request per pause, not per key). */
export const useMedicineSearch = (query: MedicineQuery) => {
  const text = useDebounced(query.text)
  const q = { ...query, text }
  return useQuery({
    queryKey: ['medicines', q],
    queryFn: () => (LIVE ? liveSearchMedicines(q) : services.pharmacy.searchMedicines(q)),
    placeholderData: keepPreviousData,
  })
}

export const useTestSearch = (query: TestQuery) => {
  const text = useDebounced(query.text)
  const q = { ...query, text }
  return useQuery({
    queryKey: ['tests', q],
    queryFn: () => (LIVE ? liveSearchTests(q) : services.diagnostics.searchTests(q)),
    placeholderData: keepPreviousData,
  })
}

/** Demo: the bundled articles. Live: the FAQs an admin publishes (GET /public/faqs, /public/faq-topics). */
export const useHelpSearch = (text: string) => {
  const q = useDebounced(text)
  return useQuery({
    queryKey: ['help', q],
    queryFn: () => (LIVE ? (require('../services/live/help') as typeof import('../services/live/help')).searchHelp(q) : services.help.search(q)),
    placeholderData: keepPreviousData,
  })
}

/** Admin-published banners for a placement; a failed load just shows none. */
export const useBanners = (placement: BannerPlacement) =>
  useQuery({ queryKey: ['banners', placement], queryFn: () => services.content.banners(placement), staleTime: 5 * 60_000 })

/** Admin-published articles for Help (the latest few). */
export const useArticles = () => useQuery({ queryKey: ['articles'], queryFn: () => services.content.articles(), staleTime: 5 * 60_000 })

export const useArticle = (slug: string | null) =>
  useQuery({ queryKey: ['article', slug], queryFn: () => services.content.article(slug!), enabled: Boolean(slug) })

/* ---------------------------------------------- Live catalogue details (pharmacy, diagnostics) */

/** Live: loads a medicine's page (price, stock, about, side effects) into the catalogue. */
export const useMedicineDetail = (code: string | undefined) =>
  useQuery({ queryKey: ['medicine', code], queryFn: () => loadMedicine(code!), enabled: LIVE && Boolean(code) })

/** Live: loads a test's page (description, preparation, what it covers) into the catalogue. */
export const useTestDetail = (code: string | null | undefined) =>
  useQuery({ queryKey: ['lab-test', code], queryFn: () => loadTest(code!), enabled: LIVE && Boolean(code) })

/** Live: the labs that offer a test, with their price for it (and, with a pincode, whether each collects at home there). */
export const useLabsFor = (testCode: string | null | undefined, pincode?: string, city?: string) =>
  useQuery({ queryKey: ['labs', testCode, pincode ?? '', city ?? ''], queryFn: () => loadLabsFor([testCode!], pincode || undefined, city || undefined), enabled: LIVE && Boolean(testCode) })

/** Live: collection slots on a day ("2026-11-17"). */
export const useLabSlots = (isoDate: string, enabled = true) =>
  useQuery({ queryKey: ['lab-slots', isoDate], queryFn: () => loadLabSlots(isoDate), enabled: LIVE && enabled, staleTime: 30_000 })
