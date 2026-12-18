/**
 * Live diagnostics: the test catalogue (/public/lab-tests, /public/test-categories), labs that
 * price the chosen tests (/public/labs?tests=), collection slots (/public/lab-slots) and the
 * patient's lab bookings (/patient/diagnostics/bookings). Test, lab and booking codes are the ids.
 */
import { create } from 'zustand'
import type { CollectionMethod, DiagnosticOrder, Lab, LabTest, TestCategory, TestDetail } from '../../types'
import type { TestFilter, TestQuery } from '../../domain/catalogue'
import { collectionWindow, formatShortYear, from24h, fromIso, type CalendarDate, type Period, type SlotView } from '../../domain/schedule'
import { SCENE } from '../../mock-data/media'
import { mergeCatalog, useCatalog } from '../../store/catalog'
import { ServiceError } from '../errors'
import { allRows, api, qs } from './http'
import { atToDay, atToTime, num } from './map'
import { addressLine, type ApiAddressSnapshot } from './pharmacy'

export interface ApiLabTest {
  code: string
  name: string
  shortName: string
  category: { name: string; slug: string } | null
  parameters: number
  mrp: number | string
  price: number | string
  discountPct: number
  fasting: string
  reportHours: number
  homeCollection: boolean
  sampleTypes: string[]
  description?: string | null
  prep?: string[]
  covers?: string[]
  audience?: string[]
}

interface Page<T> {
  rows: T[]
  total: number
  page: number
  pageSize: number
}

const hours = (h: number) => `${h} ${h === 1 ? 'hour' : 'hours'}`

export function toLabTest(t: ApiLabTest): LabTest {
  return {
    id: t.code,
    name: t.name,
    short: t.shortName,
    parameters: t.parameters,
    price: num(t.price),
    mrp: num(t.mrp),
    fasting: t.fasting,
    reportIn: hours(t.reportHours),
    homeCollection: t.homeCollection,
    category: t.category?.name ?? '',
    description: t.description ?? '',
    prep: t.prep ?? [],
  }
}

/** What a test covers and who it's for, loaded when its page opens. */
export const useTestDetails = create<{ byCode: Record<string, TestDetail> }>(() => ({ byCode: {} }))

const FILTER: Record<TestFilter, string> = {
  All: 'all',
  'Home collection': 'home_collection',
  'No fasting': 'no_fasting',
  'Under ₹700': 'under_700',
  'Same-day report': 'same_day',
}

const categorySlug = (name?: string) =>
  name ? useCatalog.getState().testCategories.find((c) => c.name === name || c.id === name)?.id ?? name : undefined

export async function searchTests(q: TestQuery): Promise<LabTest[]> {
  const page = { rows: await allRows((p) => api.pub<Page<ApiLabTest>>(p), 'public/lab-tests', { q: q.text.trim().slice(0, 100), category: categorySlug(q.category), filter: FILTER[q.filter] }, { maxPages: 6 }) }
  // The list omits descriptions; keep any already loaded from a test's page.
  const known = useCatalog.getState().labTests
  const list = page.rows.map((r) => {
    const t = toLabTest(r)
    const had = known.find((k) => k.id === t.id)
    return had ? { ...t, description: had.description, prep: had.prep } : t
  })
  mergeCatalog('labTests', list)
  return list
}

export async function loadTest(code: string): Promise<LabTest> {
  const t = await api.pub<ApiLabTest>(`public/lab-tests/${encodeURIComponent(code)}`)
  const test = toLabTest(t)
  mergeCatalog('labTests', [test])
  useTestDetails.setState((s) => ({ byCode: { ...s.byCode, [t.code]: { covers: t.covers ?? [], audience: t.audience ?? [] } } }))
  return test
}

export async function loadTestCatalog() {
  const [categories, first] = await Promise.all([
    api.pub<{ name: string; slug: string; tests: number }[]>('public/test-categories'),
    api.pub<Page<ApiLabTest>>('public/lab-tests?limit=50'),
  ])
  const testCategories: TestCategory[] = categories.map((c) => ({ id: c.slug, name: c.name, tests: c.tests }))
  useCatalog.setState({ testCategories })
  mergeCatalog('labTests', first.rows.map(toLabTest))
}

/* -------------------------------------------------------------------- Labs */

interface ApiLab {
  code: string
  name: string
  locality: string
  nabl: { number: string; expiry: string } | null
  rating: number | string
  reviews?: number
  homeCollection: boolean
  price: number | string
  distanceKm: number | null
  reportHours: number
}

/**
 * Labs that price every one of `testCodes`; each lab's price for a single test is remembered on it.
 * With the collection address's `pincode`, also which of them collect at home there (the server's
 * service areas: `method=home_collection&pincode=`), kept per pincode on `homeAt`, so the lab list
 * and the collection-method screen don't offer a home collection the booking would refuse.
 */
export async function loadLabsFor(testCodes: string[], pincode?: string, city?: string): Promise<Lab[]> {
  const tests = testCodes.join(',')
  const cityKey = city?.trim().toLowerCase()
  const [rows, serving, local] = await Promise.all([
    api.pub<ApiLab[]>(`public/labs${qs({ tests, sort: 'price' })}`),
    pincode
      ? api
          .pub<ApiLab[]>(`public/labs${qs({ tests, sort: 'price', method: 'home_collection', pincode })}`)
          // 422: a test needs a lab visit, so nobody collects these at home.
          .catch((e) => (e instanceof ServiceError && e.code === 'invalid' ? [] : Promise.reject(e)))
      : Promise.resolve(null),
    // Which of them are in the patient's city (the rest are offered apart, as lab visits elsewhere).
    cityKey ? api.pub<ApiLab[]>(`public/labs${qs({ tests, sort: 'price', city: city!.trim() })}`).catch(() => null) : Promise.resolve(null),
  ])
  const known = useCatalog.getState().labs
  const list = rows.map((l, i): Lab => {
    const had = known.find((k) => k.id === l.code)
    const testPrices = { ...had?.testPrices, ...(testCodes.length === 1 ? { [testCodes[0]]: num(l.price) } : {}) }
    const homeAt = serving && pincode ? { ...had?.homeAt, [pincode]: serving.some((x) => x.code === l.code) } : had?.homeAt
    const inCity = local && cityKey ? { ...had?.inCity, [cityKey]: local.some((x) => x.code === l.code) } : had?.inCity
    return {
      id: l.code,
      name: l.name,
      rating: num(l.rating),
      reviews: l.reviews ?? 0,
      distanceKm: l.distanceKm ?? 0,
      price: num(l.price),
      homeCollection: l.homeCollection,
      nabl: Boolean(l.nabl),
      slots: had?.slots ?? 0,
      photo: i % 2 ? SCENE.labTeam : SCENE.lab,
      locality: l.locality,
      testPrices,
      reportHours: l.reportHours,
      ...(homeAt ? { homeAt } : {}),
      ...(inCity ? { inCity } : {}),
    }
  })
  mergeCatalog('labs', list)
  return list
}

/* ------------------------------------------------------------------- Slots */

export interface ApiLabSlot {
  time: string
  startsAt: string
  endsAt: string
  period: Period
  available: boolean
}

export interface LabSlotGroup {
  period: 'Morning' | 'Afternoon'
  slots: SlotView[]
}

/**
 * The day's collection windows. With `labCode`, that lab's own: a window it has filled, closed
 * (blackout) or passed the cut-off for is unavailable, so the patient can't pick a slot the
 * booking would then refuse. Without one, the generic windows.
 */
export async function loadLabSlots(isoDate: string, labCode?: string): Promise<ApiLabSlot[]> {
  if (!labCode) return api.pub<ApiLabSlot[]>(`public/lab-slots${qs({ date: isoDate })}`)
  const r = await api.pub<{ windows: ApiLabSlot[] }>(`public/lab-slots${qs({ date: isoDate, labCode })}`)
  return r.windows
}

/** The server's slots in the app's groups (times as "6:30 AM"). */
export function slotGroups(slots: ApiLabSlot[], selected: string | null): LabSlotGroup[] {
  const groups: LabSlotGroup[] = []
  for (const s of slots) {
    const period = s.period === 'Morning' ? 'Morning' : 'Afternoon'
    let g = groups.find((x) => x.period === period)
    if (!g) groups.push((g = { period, slots: [] }))
    const time = from24h(s.time)
    g.slots.push({ time, state: !s.available ? 'booked' : time === selected ? 'selected' : 'free' })
  }
  return groups
}

/* ---------------------------------------------------------------- Bookings */

export interface ApiLabBooking {
  code: string
  status: string
  stage: string
  method: 'home_collection' | 'lab_visit'
  lab: { code: string; name: string; locality?: string | null }
  slot: { date: string; window: string; startsAt: string; endsAt: string }
  address: ApiAddressSnapshot | null
  people: { id: number; memberId: number | null; name: string; tests: { code: string; name: string; price: number | string }[]; report: { code: string; status: string } | null }[]
  bill: { subtotal: number | string; visitDiscount: number | string; memberSaving: number | string; homeFee: number | string; total: number | string; cashDue?: number | string | null; cashDueCollected?: boolean; cashDueOutstanding?: number | string }
  paymentType: 'online' | 'cash'
  paymentStatus: string
  paymentRequired: boolean
  holdExpiresAt?: string | null
  technician: { name: string; id: string | number } | null
  collectionCode: string | null
  /** Too many wrong codes at the door: operations issues a new one. */
  codeLocked?: boolean
  canCancel: boolean
  /** What cancelling now would refund; null when the patient can't cancel. */
  cancelRefund?: number | string | null
  canReschedule?: boolean
  reschedulesLeft?: number
  missed?: boolean
  recollection?: { reason: string | null; people: { id: number; name: string; reason: string | null }[]; slot: { date: string; window: string } } | null
  cancellation: { reason?: string | null; at?: string | null; refundAmount?: number | string | null } | null
  createdAt: string
  history?: { from: string | null; to: string; at: string }[]
}

/** The server's statuses on the app's five tracking steps. */
const LAB_STEP: Record<string, number> = {
  pending_payment: 0,
  scheduled: 0,
  agent_assigned: 1,
  agent_on_the_way: 1,
  collecting: 1,
  sample_collected: 2,
  processing: 3,
  report_ready: 4,
}

export const methodLabel = (m: ApiLabBooking['method']): CollectionMethod => (m === 'lab_visit' ? 'Lab Visit' : 'Home Collection')

const when = (at: string) => `${atToDay(at)}, ${atToTime(at)}`

export function toDiagnosticOrder(b: ApiLabBooking): DiagnosticOrder {
  const date: CalendarDate = fromIso(b.slot.date)
  const window = collectionWindow(from24h(b.slot.window.split('–')[0].trim()))
  const tests = b.people.flatMap((p) => p.tests)
  const testNames = [...new Set(tests.map((t) => t.name))]
  const stageTimes: string[] = []
  for (const h of b.history ?? []) {
    const step = LAB_STEP[h.to]
    if (step !== undefined && !stageTimes[step]) stageTimes[step] = when(h.at)
  }
  if (!stageTimes[0]) stageTimes[0] = when(b.createdAt)
  const reportedAt = (b.history ?? []).find((h) => h.to === 'report_ready')?.at
  return {
    id: b.code,
    kind: 'diagnostics',
    placedAt: Date.parse(b.createdAt),
    testId: tests[0]?.code ?? '',
    labId: b.lab.code,
    method: methodLabel(b.method),
    date: formatShortYear(date),
    slot: window.full,
    slotCompact: window.compact,
    address: b.method === 'lab_visit' ? [b.lab.name, b.lab.locality].filter(Boolean).join(', ') : addressLine(b.address),
    technician: b.technician ? { name: b.technician.name, id: String(b.technician.id), mobile: '' } : { name: '', id: '', mobile: '' },
    amount: num(b.bill.total),
    listed: num(b.bill.subtotal),
    // An unknown (newer) status stays on the first step rather than breaking the tracker.
    fixedStage: LAB_STEP[b.status] ?? 0,
    stageTimes,
    status: b.status === 'cancelled' ? 'cancelled' : 'active',
    reportedWhen: b.status === 'report_ready' ? (reportedAt ? `Report ready · ${atToDay(reportedAt)}` : 'Report ready') : undefined,
    title: testNames.length > 1 ? `${testNames.length} tests` : testNames[0] ?? '',
    testNames,
    labName: b.lab.name,
    slotDate: b.slot.date,
    // A payment hold that lapsed (the server cancels it shortly) isn't "Waiting for payment" any more.
    statusLabel: b.status === 'pending_payment' && !b.paymentRequired ? 'Payment not completed' : b.stage,
    canCancel: b.canCancel,
    collectionCode: b.collectionCode ?? undefined,
    codeLocked: b.codeLocked ? true : undefined,
    reportCodes: b.people.map((p) => p.report?.code).filter((c): c is string => Boolean(c)),
    paymentRequired: b.paymentRequired,
    holdExpiresAt: b.paymentRequired ? (b.holdExpiresAt ?? null) : null,
    paymentType: b.paymentType,
    paymentStatus: b.paymentStatus,
    bill: { subtotal: num(b.bill.subtotal), visitDiscount: num(b.bill.visitDiscount), memberSaving: num(b.bill.memberSaving), homeFee: num(b.bill.homeFee), ...(num(b.bill.cashDue) > 0 ? { cashDue: num(b.bill.cashDue), cashDueCollected: Boolean(b.bill.cashDueCollected), cashDueOutstanding: num(b.bill.cashDueOutstanding ?? 0) } : {}) },
    refunded: b.cancellation?.refundAmount != null ? num(b.cancellation.refundAmount) : undefined,
    canReschedule: b.canReschedule ?? false,
    reschedulesLeft: b.reschedulesLeft,
    missed: b.missed ? true : undefined,
    recollection: b.recollection
      ? { reason: b.recollection.reason, people: b.recollection.people.map((p) => p.name), when: `${formatShortYear(fromIso(b.recollection.slot.date))}, ${b.recollection.slot.window}` }
      : null,
  }
}

/** Moves a booking to another collection window (`slotStart`: the window's start, from the lab's slots). */
export async function rescheduleLabBooking(code: string, slotStart: string): Promise<DiagnosticOrder> {
  return toDiagnosticOrder(await api.post<ApiLabBooking>(`patient/diagnostics/bookings/${encodeURIComponent(code)}/reschedule`, { slotStart }))
}

export async function listLabBookings(): Promise<DiagnosticOrder[]> {
  return (await allRows((p) => api.get<Page<ApiLabBooking>>(p), 'patient/diagnostics/bookings', { scope: 'all' })).map(toDiagnosticOrder)
}

export async function loadLabBooking(code: string): Promise<DiagnosticOrder> {
  return toDiagnosticOrder(await api.get<ApiLabBooking>(`patient/diagnostics/bookings/${encodeURIComponent(code)}`))
}

export async function cancelLabBooking(code: string, reason?: string): Promise<DiagnosticOrder> {
  return toDiagnosticOrder(await api.post<ApiLabBooking>(`patient/diagnostics/bookings/${encodeURIComponent(code)}/cancel`, reason ? { reason } : {}))
}
