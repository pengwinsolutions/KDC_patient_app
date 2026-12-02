import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { CartLine, CartPrescription } from '../types'
import { seedCart } from '../mock-data/mock'
import { LIVE } from '../services/config'
import { persistStorage } from './storage'
import { MAX_QTY_PER_ITEM } from '../domain/catalogue'

/** No more of one medicine than the server takes in an order. */
const capped = (qty: number) => Math.min(MAX_QTY_PER_ITEM, qty)

interface CartState {
  lines: CartLine[]
  prescription: CartPrescription | null
  add: (medicineId: string, qty?: number) => void
  setQty: (medicineId: string, qty: number) => void
  remove: (medicineId: string) => void
  /** Ensures each medicine is present, keeping quantities already chosen. */
  addPrescribed: (medicineIds: string[], prescription: CartPrescription) => void
  attachPrescription: (prescription: CartPrescription) => void
  clearPrescriptionIf: (uploadId: string) => void
  clear: () => void
  reset: () => void
}

/** Live: an empty cart (it isn't kept on the phone). */
const seed = LIVE
  ? { lines: [] as CartLine[], prescription: null as CartPrescription | null }
  : {
      lines: seedCart.lines,
      prescription: { source: 'kdc', label: seedCart.prescriptionLabel } as CartPrescription | null,
    }

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      ...seed,
      add: (medicineId, qty = 1) =>
        set((s) => {
          const existing = s.lines.find((l) => l.medicineId === medicineId)
          return {
            lines: existing
              ? s.lines.map((l) => (l.medicineId === medicineId ? { medicineId, qty: capped(l.qty + qty) } : l))
              : [...s.lines, { medicineId, qty: capped(qty) }],
          }
        }),
      setQty: (medicineId, qty) =>
        set((s) => ({
          lines:
            qty <= 0
              ? s.lines.filter((l) => l.medicineId !== medicineId)
              : s.lines.map((l) => (l.medicineId === medicineId ? { medicineId, qty: capped(qty) } : l)),
        })),
      remove: (medicineId) => set((s) => ({ lines: s.lines.filter((l) => l.medicineId !== medicineId) })),
      addPrescribed: (medicineIds, prescription) =>
        set((s) => ({
          prescription,
          lines: [
            ...s.lines,
            ...medicineIds.filter((id) => !s.lines.some((l) => l.medicineId === id)).map((medicineId) => ({ medicineId, qty: 1 })),
          ],
        })),
      attachPrescription: (prescription) => set({ prescription }),
      clearPrescriptionIf: (uploadId) =>
        set((s) =>
          s.prescription?.source === 'upload' && s.prescription.uploadId === uploadId ? { prescription: null } : s,
        ),
      clear: () => set({ lines: [], prescription: null }),
      reset: () => set(seed),
    }),
    { name: 'cart', storage: persistStorage },
  ),
)

/** Quantity to show on list cards; a first-launch line keeps its Add button. */
export const useListQty = (medicineId: string) =>
  useCart((s) => {
    const line = s.lines.find((l) => l.medicineId === medicineId)
    return line && !line.seeded ? line.qty : undefined
  })
