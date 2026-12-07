/**
 * Doctors grouped by how near they are to the patient: their area first, then the rest of
 * their city (closest first), the rest of their state, then everyone else (still bookable
 * for video consultations). The server already ranks this way (`near`, `region`,
 * `area`, `lat`/`lng`); grouping here also covers an older server that doesn't, and keeps
 * each group in the order the sort put it.
 */
import type { Doctor } from '../types'
import { STATE_CITIES } from './cities'

export interface Place {
  city?: string
  state?: string
  area?: string
}

export interface DoctorGroup {
  key: 'area' | 'city' | 'state' | 'rest'
  title: string
  doctors: Doctor[]
}

/** A doctor this close to the patient's area point counts as in their area (the server's AREA_KM). */
export const AREA_KM = 3

const norm = (s?: string) => (s ?? '').trim().toLowerCase()

/** In the patient's city: the server's flag, or the same city name. */
export function isNearby(d: Doctor, place: Place): boolean {
  return Boolean(d.nearby) || (!!norm(place.city) && norm(d.city ?? d.locality) === norm(place.city))
}

/** In the patient's area: the server's flag, the same locality in their city, or a few km away. */
export function isInArea(d: Doctor, place: Place): boolean {
  if (d.inArea) return true
  if (!norm(place.area)) return false
  return (norm(d.locality) === norm(place.area) && (!d.city || norm(d.city) === norm(place.city))) || (d.distanceKm > 0 && d.distanceKm <= AREA_KM)
}

const rank = (d: Doctor, place: Place) => (isInArea(d, place) ? 0 : isNearby(d, place) ? 1 : 2)

/** The patient's area first, then the rest of their city, keeping the order within each. */
export function nearbyFirst(doctors: Doctor[], place: Place): Doctor[] {
  if (!norm(place.city)) return doctors
  return doctors.map((d, i) => ({ d, i, r: rank(d, place) })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.d)
}

/** The groups to show; a single untitled group when the patient's city isn't known. */
export function groupByPlace(doctors: Doctor[], place: Place): DoctorGroup[] {
  const city = place.city?.trim()
  if (!city) return [{ key: 'rest', title: '', doctors }]
  const area = place.area?.trim()
  const stateCities = new Set((STATE_CITIES[place.state ?? ''] ?? []).map(norm))
  const groups: DoctorGroup[] = [
    { key: 'area', title: `In your area · ${area}`, doctors: [] },
    { key: 'city', title: '', doctors: [] },
    { key: 'state', title: `Elsewhere in ${place.state}`, doctors: [] },
    { key: 'rest', title: 'More doctors · consult online', doctors: [] },
  ]
  for (const d of doctors) {
    if (area && isInArea(d, place)) groups[0].doctors.push(d)
    else if (isNearby(d, place)) groups[1].doctors.push(d)
    else if (stateCities.has(norm(d.city ?? d.locality))) groups[2].doctors.push(d)
    else groups[3].doctors.push(d)
  }
  groups[1].title = groups[0].doctors.length ? `More in ${city}, closest first` : `Near you in ${city}`
  return groups.filter((g) => g.doctors.length)
}
