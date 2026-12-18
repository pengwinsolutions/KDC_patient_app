import type { CartLine, CartPrescription, Lab, LabTest, Medicine, PatientReport, PrescribedMedicine, PrescriptionSummary } from '../types'
import { labTestPrice } from './pricing'
import { MOCK_TODAY } from './schedule'

const matches = (values: string[], text: string) => {
  const needle = text.trim().toLowerCase()
  return !needle || values.some((v) => v.toLowerCase().includes(needle))
}

/* --------------------------------------------------------------- Medicines */

export type MedicineFilter = 'All' | 'Prescription' | 'Over the counter' | 'In stock' | 'Under ₹200'

export interface MedicineQuery {
  text: string
  filter: MedicineFilter
  category?: string
}

export function searchMedicines(medicines: Medicine[], q: MedicineQuery): Medicine[] {
  return medicines.filter((m) => {
    if (!matches([m.name, m.generic, m.brand, m.category], q.text)) return false
    if (q.category && !q.category.toLowerCase().startsWith(m.category.toLowerCase().split(' ')[0])) return false
    switch (q.filter) {
      case 'Prescription':
        return m.rx
      case 'Over the counter':
        return !m.rx
      case 'In stock':
        return m.inStock
      case 'Under ₹200':
        return m.price < 200
      default:
        return true
    }
  })
}

/* ------------------------------------------------- Prescribed → catalogue */

/** The server's limit on each medicine in one order (KDC_backend pharmacy.dto MAX_QTY_PER_ITEM). */
export const MAX_QTY_PER_ITEM = 10

/** What a prescription item says about the medicine (the name the doctor wrote, its salts, its strength). */
export type PrescribedName = Pick<PrescribedMedicine, 'name' | 'generic'> & { strength?: string; medicineCode?: string }

const UNIT = '(?:mg|mcg|µg|g|ml|iu|%)'
/** Dosage forms and pack words: "Tablet", "Strip of 10", "10's" say nothing about which medicine it is. */
const FORM_WORDS = /\b(?:tablets?|tabs?|capsules?|caps?|syrups?|suspensions?|susp|injections?|inj|drops?|creams?|ointments?|gels?|sachets?|lotions?|solutions?|soln|oral|film|coated|strips?|packs?|bottles?|vials?|tubes?)\b/g

/**
 * A medicine name as the matcher compares it: lower case, no punctuation, dosage forms and pack
 * sizes dropped, and strengths written one way ("40 MG" → "40mg"). "Telma-40 Tablet" and
 * "TELMA 40mg tab" both become "telma 40mg"... once the bare 40 is read as the strength.
 */
export function normaliseMedicineName(name: string): string {
  return ` ${name.toLowerCase()} `
    .replace(/[®™]/g, '')
    .replace(/\b(?:strip|pack|bottle|box) of \d+\b/g, ' ')
    .replace(/\b\d+\s*['’]?s\b/g, ' ')
    .replace(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${UNIT}(?![a-z])`, 'g'), (m) => m.replace(/\s+/g, ''))
    // Decimal points stay ("2.5mg"); every other mark is a space.
    .replace(/(\d)\.(\d)/g, '$1§$2')
    .replace(/[^a-z0-9%µ+§]+/g, ' ')
    .replace(/§/g, '.')
    .replace(FORM_WORDS, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The numbers of the strengths in a name ("Metformin 500mg / Glimepiride 1mg" → ["1", "500"]). */
function strengths(text: string): string[] {
  return [...new Set((normaliseMedicineName(text).match(/\b\d+(?:\.\d+)?/g) ?? []).map((n) => String(Number(n))))].sort()
}

/** The name without its strengths: what the product is called. */
const nameKey = (text: string) =>
  normaliseMedicineName(text)
    .replace(new RegExp(`\\b\\d+(?:\\.\\d+)?${UNIT}?(?![a-z])`, 'g'), ' ')
    .replace(/\s+/g, ' ')
    .trim()

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

/**
 * How well a catalogue medicine answers a prescription item: 3 the same name, 2 the same product
 * at the same strength (written differently), 1 the same salts at the same strength (a generic
 * equivalent; both must state a strength), 0 not this medicine. A different strength never matches.
 */
export function prescribedMatch(p: PrescribedName, m: Pick<Medicine, 'name' | 'generic'>): 0 | 1 | 2 | 3 {
  const pName = normaliseMedicineName(p.name)
  if (!pName) return 0
  if (pName === normaliseMedicineName(m.name)) return 3
  const want = strengths([p.name, p.strength ?? ''].join(' '))
  const have = strengths(m.name)
  const strengthOk = !want.length || !have.length || sameList(want, have)
  if (strengthOk && nameKey(p.name) && nameKey(p.name) === nameKey(m.name)) return 2
  const generic = nameKey(p.generic ?? '')
  if (!generic) return 0
  const pStrength = want.length ? want : strengths(p.generic ?? '')
  const mStrength = have.length ? have : strengths(m.generic ?? '')
  if (pStrength.length && sameList(pStrength, mStrength) && generic === nameKey(m.generic ?? '')) return 1
  return 0
}

/** The catalogue's best answer to a prescription item: the closest match, in stock first. */
export function findPrescribed(p: PrescribedName, list: Medicine[]): Medicine | undefined {
  // The same product (however it's written) ranks alike, so one in stock wins over an exact name that isn't.
  const scored = list.map((m) => ({ m, match: Math.min(2, prescribedMatch(p, m)) })).filter((x) => x.match > 0)
  if (!scored.length) return undefined
  const top = Math.max(...scored.map((x) => x.match))
  const best = scored.filter((x) => x.match === top).map((x) => x.m)
  // A name with no strength ("Paracetamol") that fits several strengths is the patient's choice, not ours.
  if (new Set(best.map((m) => strengths(m.name).join('+'))).size > 1) return undefined
  return best.find((m) => m.inStock) ?? best[0]
}

/* ------------------------------------------------------------------- Cart */

/**
 * A KDC+ prescription only covers what it lists (the same matching as the reorder, against the
 * prescription attached to the cart when it carries its items); an upload is verified whole.
 * An item the doctor picked from the catalogue covers only that medicine, as the server checks it.
 */
export function rxCoverage(
  lines: CartLine[],
  medicines: Medicine[],
  prescription: CartPrescription | null,
  prescribed: PrescribedName[],
): { required: boolean; covered: boolean; missing: Medicine[] } {
  const rxInCart = lines
    .map((l) => medicines.find((m) => m.id === l.medicineId))
    .filter((m): m is Medicine => Boolean(m?.rx))
  if (!rxInCart.length) return { required: false, covered: true, missing: [] }
  if (prescription?.source === 'upload') return { required: true, covered: true, missing: [] }
  const listed = prescription?.source === 'kdc' ? prescription.items ?? prescribed : []
  const missing =
    prescription?.source === 'kdc'
      ? rxInCart.filter((m) => !listed.some((p) => (p.medicineCode ? p.medicineCode === m.id : prescribedMatch(p, m) > 0)))
      : rxInCart
  return { required: true, covered: missing.length === 0, missing }
}

export const cartSubtotal = (lines: CartLine[], medicines: Medicine[]) =>
  lines.reduce((sum, l) => sum + (medicines.find((m) => m.id === l.medicineId)?.price ?? 0) * l.qty, 0)

/* ------------------------------------------------------------- Diagnostics */

export type TestFilter = 'All' | 'Home collection' | 'No fasting' | 'Under ₹700' | 'Same-day report'

export interface TestQuery {
  text: string
  filter: TestFilter
  category?: string
}

export function searchTests(tests: LabTest[], q: TestQuery): LabTest[] {
  return tests.filter((t) => {
    if (!matches([t.name, t.short, t.category], q.text)) return false
    if (q.category && t.category !== q.category) return false
    switch (q.filter) {
      case 'Home collection':
        return t.homeCollection
      case 'No fasting':
        return t.fasting === 'Not required'
      case 'Under ₹700':
        return t.price < 700
      case 'Same-day report':
        return parseInt(t.reportIn, 10) <= 12
      default:
        return true
    }
  })
}

export type LabSort = 'Nearest' | 'Lowest price' | 'Highest rated' | 'Fastest report'

export function sortLabs(labs: Lab[], sort: LabSort): Lab[] {
  const sorted = [...labs]
  if (sort === 'Nearest') return sorted.sort((a, b) => a.distanceKm - b.distanceKm)
  if (sort === 'Lowest price') return sorted.sort((a, b) => a.price - b.price)
  if (sort === 'Highest rated') return sorted.sort((a, b) => b.rating - a.rating)
  /* Live: the lab's report time for the tests. Demo: more open slots means the sample reaches the bench sooner. */
  if (sorted.some((l) => l.reportHours !== undefined)) return sorted.sort((a, b) => (a.reportHours ?? Infinity) - (b.reportHours ?? Infinity))
  return sorted.sort((a, b) => b.slots - a.slots)
}

/**
 * A lab's price for a test. Live: the lab's own price for it (GET /public/labs?tests=), or the
 * test's listed price until the labs have loaded. Demo: proportional to the lab's reference rate.
 */
export function labPriceFor(test: LabTest, lab: Lab): number {
  if (lab.testPrices) return lab.testPrices[test.id] ?? test.price
  return labTestPrice(test.price, lab.price)
}

export function cheapestLabPrice(test: LabTest, labs: Lab[]): number {
  const prices = labs.filter((l) => !l.testPrices || test.id in l.testPrices).map((l) => labPriceFor(test, l))
  return prices.length ? Math.min(...prices) : test.price
}

export type ReportFilter = 'All' | 'Blood tests' | 'Imaging' | 'Needs attention' | 'This year'

export function searchReports(reports: PatientReport[], text: string, filter: ReportFilter): PatientReport[] {
  return reports.filter((r) => {
    if (!matches([r.name, r.lab], text)) return false
    if (filter === 'Blood tests') return r.kind === 'blood'
    if (filter === 'Imaging') return r.kind === 'imaging'
    if (filter === 'Needs attention') return r.flagged > 0
    if (filter === 'This year') return r.month.endsWith(String(MOCK_TODAY.year))
    return true
  })
}

/* ----------------------------------------------------------- Prescriptions */

export function searchPrescriptions(
  items: PrescriptionSummary[],
  doctorName: (id: string) => string,
  text: string,
  segment: 'all' | 'active' | 'past',
): PrescriptionSummary[] {
  return items.filter((p) => {
    if (segment === 'active' && p.status !== 'active') return false
    if (segment === 'past' && p.status === 'active') return false
    return matches([doctorName(p.doctorId), p.specialty, p.date, p.rxId], text)
  })
}
