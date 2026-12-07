/**
 * The departments the Doctors screen offers: a fixed list (the same on every server), so the
 * screen never empties or reshuffles while doctors join. `id` is the directory's specialty slug;
 * a department without a doctor yet still opens, and the list says so.
 */
import type { Specialty } from '../types'

export const DEPARTMENTS: Specialty[] = [
  { id: 'general-medicine', name: 'General Physician', count: 0, icon: 'stethoscope' },
  { id: 'cardiology', name: 'Cardiology', count: 0, icon: 'heart' },
  { id: 'dermatology', name: 'Dermatology', count: 0, icon: 'sparkles' },
  { id: 'paediatrics', name: 'Paediatrics', count: 0, icon: 'baby' },
  { id: 'orthopaedics', name: 'Orthopaedics', count: 0, icon: 'bone' },
  { id: 'gynaecology', name: 'Gynaecology', count: 0, icon: 'venus' },
  { id: 'neurology', name: 'Neurology', count: 0, icon: 'brain' },
  { id: 'ent', name: 'ENT', count: 0, icon: 'ear' },
  { id: 'ophthalmology', name: 'Ophthalmology', count: 0, icon: 'eye' },
  { id: 'psychiatry', name: 'Psychiatry', count: 0, icon: 'smile' },
  { id: 'dentistry', name: 'Dentistry', count: 0, icon: 'tooth' },
  { id: 'diabetology', name: 'Diabetology', count: 0, icon: 'droplet' },
  { id: 'endocrinology', name: 'Endocrinology', count: 0, icon: 'activity' },
  { id: 'nephrology', name: 'Nephrology', count: 0, icon: 'flask' },
  { id: 'pulmonology', name: 'Pulmonology', count: 0, icon: 'heart-pulse' },
  { id: 'gastroenterology', name: 'Gastroenterology', count: 0, icon: 'pill' },
]

/** A department's directory slug, by its shown name or slug. */
export const departmentSlug = (name: string) => DEPARTMENTS.find((d) => d.name.toLowerCase() === name.trim().toLowerCase() || d.id === name.trim().toLowerCase())?.id
