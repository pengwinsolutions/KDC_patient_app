/**
 * "Download my data": a copy of the patient's records as JSON, handed to the phone's share sheet
 * (save to Files or Drive, email it…). Live: GET /patient/me/export. Demo: what's on this phone.
 */
import { Share } from 'react-native'
import { LIVE } from '../services/config'
import { api } from '../services/live/http'
import { useProfile } from '../store/profile'
import { useFamily } from '../store/family'
import { useAddresses } from '../store/addresses'
import { useAppointments } from '../store/appointments'

export async function loadMyData(): Promise<Record<string, unknown>> {
  if (LIVE) return api.get<Record<string, unknown>>('patient/me/export')
  return {
    exportedAt: new Date().toISOString(),
    profile: useProfile.getState().profile,
    familyMembers: useFamily.getState().members,
    addresses: useAddresses.getState().items,
    appointments: useAppointments.getState().items,
  }
}

// shortcut: shared as text, which Android caps near 1 MB; write a file and share its URI if exports grow past that.
export async function shareMyData(): Promise<void> {
  const data = await loadMyData()
  await Share.share({ title: 'My KDC+ data', message: JSON.stringify(data, null, 2) })
}
