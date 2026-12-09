import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { FamilyMember } from '../types'
import { familyMembers } from '../mock-data/mock'
import { services } from '../services'
import type { NewFamilyMember } from '../services/account'
import { ageFromDob } from './profile'
import { persistStorage } from './storage'
import { useBooking } from './booking'
import { LIVE } from '../services/config'

/** Live: empty until GET /patient/members loads (the account holder first, as `primary`). */
const seed = LIVE ? [] : familyMembers

interface FamilyState {
  members: FamilyMember[]
  add: (member: NewFamilyMember) => Promise<FamilyMember>
  update: (id: string, changes: NewFamilyMember) => Promise<void>
  remove: (id: string) => Promise<void>
  /** Live: replaces the list with the server's. */
  setAll: (members: FamilyMember[]) => void
  reset: () => void
}

export const useFamily = create<FamilyState>()(
  persist(
    (set, get) => ({
      members: seed,
      add: async (member) => {
        const added = await services.family.add(member, ageFromDob(member.dob))
        set((s) => ({ members: [...s.members, added] }))
        return added
      },
      update: async (id, changes) => {
        const current = get().members.find((m) => m.id === id)
        if (!current) throw new Error(`Unknown member ${id}`)
        const updated = await services.family.update({ ...current, ...changes, age: ageFromDob(changes.dob) })
        set((s) => ({ members: s.members.map((m) => (m.id === id ? updated : m)) }))
      },
      remove: async (id) => {
        await services.family.remove(id)
        set((s) => ({ members: s.members.filter((m) => m.id !== id) }))
        forgetBookingPatient((m) => m !== id)
      },
      setAll: (members) => {
        set({ members })
        forgetBookingPatient((m) => members.some((x) => x.id === m))
      },
      reset: () => set({ members: seed }),
    }),
    { name: 'family', storage: persistStorage },
  ),
)

/**
 * A booking draft for a member who is no longer on the account goes back to the account holder,
 * as the summary shows it (otherwise the slot would be held for the removed member and refused).
 */
function forgetBookingPatient(stillThere: (memberId: string) => boolean) {
  const { patientId, setPatient } = useBooking.getState()
  if (patientId && !stillThere(patientId)) setPatient(LIVE ? '' : useFamily.getState().members[0]?.id ?? '')
}

/** How a family member is named on a booking. */
export const patientLabel = (m: FamilyMember) => (m.primary ? m.name : `${m.name} (${m.relation})`)
