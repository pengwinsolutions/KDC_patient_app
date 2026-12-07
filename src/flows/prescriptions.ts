import { useCart } from '../store/cart'
import { useCatalog } from '../store/catalog'
import { LIVE } from '../services/config'
import { findPrescribed, normaliseMedicineName, type PrescribedName } from '../domain/catalogue'
import type { Medicine, PrescriptionDoc } from '../types'

/** What a reorder put in the cart, and what it couldn't. */
export interface ReorderResult {
  added: Medicine[]
  /** Prescribed medicines the pharmacy doesn't sell (no catalogue match). */
  notFound: string[]
  /** In the catalogue but out of stock right now: not added. */
  unavailable: string[]
  /** The prescription has lapsed: medicines were added, but it can't cover prescription-only ones. */
  expired: boolean
  /** Live: the doctor cancelled it (also counted as expired: it can't cover anything). */
  cancelled?: boolean
}

/** What to search the catalogue for: the brand word (first word of the name), then the salt. */
function searchTerms(p: PrescribedName): string[] {
  const first = (text: string) => normaliseMedicineName(text).split(' ').find((w) => /^[a-z]{3,}/.test(w)) ?? ''
  return [...new Set([first(p.name), first(p.generic ?? '')].filter(Boolean))]
}

/**
 * Live: the catalogue entry for a prescribed medicine: by the catalogue code the prescription carries
 * when the doctor picked one (exact), else by name:
 * spelling, dosage form and how the strength is written don't matter, a different strength never
 * matches, and a generic with the same salts and strength does (domain/catalogue findPrescribed).
 */
async function findMedicine(p: PrescribedName): Promise<Medicine | undefined> {
  // The catalogue entry the doctor picked, by its code: exact, when it's in stock.
  const exact = p.medicineCode ? await findByCode(p.medicineCode) : undefined
  if (exact?.inStock) return exact
  const named = await findByName(p)
  // Out of stock (or gone): an in-stock equivalent by name, else the prescribed one (reported unavailable).
  return named?.inStock ? named : exact ?? named
}

async function findByCode(code: string): Promise<Medicine | undefined> {
  const known = useCatalog.getState().medicines.find((m) => m.id === code)
  if (known?.inStock) return known
  const { loadMedicine } = require('../services/live/pharmacy') as typeof import('../services/live/pharmacy')
  return loadMedicine(code).catch(() => known)
}

async function findByName(p: PrescribedName): Promise<Medicine | undefined> {
  const known = findPrescribed(p, useCatalog.getState().medicines)
  if (known?.inStock) return known
  const { searchMedicines } = require('../services/live/pharmacy') as typeof import('../services/live/pharmacy')
  const found: Medicine[] = known ? [known] : []
  for (const text of searchTerms(p)) {
    found.push(...(await searchMedicines({ text, filter: 'All' }).catch(() => [] as Medicine[])))
    const hit = findPrescribed(p, found)
    if (hit?.inStock) return hit
  }
  return findPrescribed(p, found)
}

/**
 * Puts everything on a prescription in the cart, linked to that prescription (when it's still
 * valid), and says what couldn't be added. The cart keeps the list, so it can show it too.
 */
export async function orderPrescription(doc: PrescriptionDoc, doctorName: string): Promise<ReorderResult> {
  if (LIVE) {
    const items = doc.medicines.map((m) => ({ name: m.name, generic: m.generic, ...(m.strength ? { strength: m.strength } : {}), ...(m.medicineCode ? { medicineCode: m.medicineCode } : {}) }))
    const found = await Promise.all(items.map((p) => findMedicine(p)))
    const added = found.filter((m): m is Medicine => Boolean(m?.inStock))
    const notFound = items.filter((_, i) => !found[i]).map((p) => p.name)
    const unavailable = items.filter((_, i) => found[i] && !found[i]!.inStock).map((p) => p.name)
    const cancelled = doc.cancelled === true
    const expired = cancelled || doc.active === false
    const ids = [...new Set(added.map((m) => m.id))]
    if (expired) {
      // A lapsed prescription is refused at checkout: add the medicines, but leave the cart's prescription as it is.
      ids.forEach((id) => !useCart.getState().lines.some((l) => l.medicineId === id) && useCart.getState().add(id))
    } else {
      useCart.getState().addPrescribed(ids, {
        source: 'kdc',
        label: `${doctorName} · ${doc.id}`,
        code: doc.id,
        items,
        ...(notFound.length ? { notFound } : {}),
        ...(unavailable.length ? { unavailable } : {}),
      })
    }
    return { added, notFound, unavailable, expired, ...(cancelled ? { cancelled } : {}) }
  }
  const { medicines } = useCatalog.getState()
  const added = doc.medicines.map((p) => medicines.find((m) => m.name === p.name)).filter((m): m is Medicine => Boolean(m))
  useCart.getState().addPrescribed(added.map((m) => m.id), { source: 'kdc', label: `${doctorName} · ${doc.id}` })
  return { added, notFound: [], unavailable: [], expired: false }
}

/** The one-line summary of a reorder for a toast ("2 of 3 added · Not available: Telma 40"). */
export function reorderSummary(r: ReorderResult, total: number): { title: string; body?: string; tone: 'success' | 'caution' } {
  const missing = [...r.notFound, ...r.unavailable]
  if (r.cancelled) return { title: `${r.added.length} of ${total} added`, body: 'This prescription was cancelled by the doctor. Upload a current one for prescription medicines.', tone: 'caution' }
  if (r.expired) return { title: `${r.added.length} of ${total} added`, body: 'This prescription has expired. Upload a current one for prescription medicines.', tone: 'caution' }
  if (!missing.length) return { title: total === 1 ? 'Added to cart' : `All ${total} added to cart`, tone: 'success' }
  return { title: `${r.added.length} of ${total} added`, body: `Not available: ${missing.join(', ')}`, tone: 'caution' }
}
