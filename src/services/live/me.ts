/**
 * The account holder: GET /patient/me fills the profile store and tells the app whether
 * onboarding is done; PATCH /patient/me saves it (the first save needs consent).
 */
import type { Profile } from '../../types'
import { useProfile } from '../../store/profile'
import { useSession } from '../../store/session'
import { formatMobile, maskMobile } from '../../validation/schemas'
import { api, download, upload } from './http'
import type { PickedFile } from '../documents'
import { ServiceError } from '../errors'
import { dayToIso, isoToDay, lower, titleCase } from './map'
import { networkCode, networkLabel } from '../../domain/mobileNetwork'

export interface MeView {
  patientId: number
  code: string
  selfMemberId: number | null
  name: string | null
  mobile: string
  email: string | null
  city: string | null
  state?: string | null
  area?: string | null
  mobileNetwork?: string | null
  dob: string | null
  age: number | null
  gender: string | null
  bloodGroup: string | null
  photoFileId: number | null
  consentGiven: boolean
  profileCompleted: boolean
  memberSince: string
}

/** The account holder's member id (their own records, bookings and timeline). */
export let selfMemberId: number | null = null

/** The profile photo, fetched once per file (it needs the session) and kept in memory only. */
let photo: { id: number; uri: string } | null = null

export function toProfile(me: MeView): Profile {
  const name = me.name ?? ''
  return {
    id: String(me.selfMemberId ?? ''),
    code: me.code,
    name,
    firstName: name.split(' ')[0] ?? '',
    mobile: formatMobile(me.mobile),
    mobileMasked: maskMobile(me.mobile),
    email: me.email ?? '',
    dob: isoToDay(me.dob),
    age: me.age ?? 0,
    gender: titleCase(me.gender),
    bloodGroup: me.bloodGroup ?? '',
    photo: photo && photo.id === me.photoFileId ? photo.uri : undefined,
    city: me.city ?? '',
    state: me.state ?? '',
    area: me.area ?? '',
    mobileNetwork: networkLabel(me.mobileNetwork),
  }
}

function adopt(me: MeView): Profile {
  selfMemberId = me.selfMemberId
  const profile = toProfile(me)
  const before = useProfile.getState().profile
  useProfile.getState().setProfile(profile)
  // Featured doctors are ranked by the patient's place: a move re-ranks them.
  if (before.id && (before.city !== profile.city || before.state !== profile.state || before.area !== profile.area)) {
    ;(require('./doctors') as typeof import('./doctors')).loadFeatured().catch(() => {})
  }
  useSession.setState({ profileComplete: me.profileCompleted, mobile: me.mobile })
  const id = me.photoFileId
  if (id && photo?.id !== id) {
    download(`files/${id}/content`, 'photo')
      .then((f) => {
        photo = { id, uri: f.dataUri }
        useProfile.getState().setProfile({ ...useProfile.getState().profile, photo: f.dataUri })
      })
      .catch(() => undefined) // initials stay
  }
  return profile
}

export async function loadMe(): Promise<MeView> {
  const me = await api.get<MeView>('patient/me')
  adopt(me)
  return me
}

/** What the patient consents to, as shown beside the checkbox; `version` is sent back with the consent. */
export interface ConsentNotice {
  version: string
  title: string
  intro: string
  items: { data: string; purpose: string }[]
  rights: string[]
}

export const loadConsentNotice = () => api.pub<ConsentNotice>('legal/consent-notice')

/** Profile fields newer than some deployed servers: left out (with a retry) when the server refuses them. */
const NEWER_FIELDS = ['mobileNetwork', 'state', 'area']

/** Saves the profile form. The first save (onboarding) gives consent: `consentNoticeVersion` is the notice the patient was shown. */
export async function saveProfile(p: Pick<Profile, 'name' | 'dob' | 'gender' | 'email' | 'bloodGroup' | 'mobileNetwork' | 'state' | 'area'> & { city?: string }, consentNoticeVersion: string | null = null, photoFile?: PickedFile | null): Promise<Profile> {
  const body: Record<string, unknown> = {
    name: p.name.trim(),
    dob: dayToIso(p.dob),
    gender: lower(p.gender),
    bloodGroup: p.bloodGroup || null,
  }
  if (p.email.trim()) body.email = p.email.trim()
  if (p.city !== undefined && p.city.trim()) body.city = p.city.trim()
  const network = networkCode(p.mobileNetwork)
  if (network) body.mobileNetwork = network
  if (p.state?.trim()) body.state = p.state.trim()
  if (p.area?.trim()) body.area = p.area.trim()
  if (consentNoticeVersion !== null) {
    body.consent = true
    body.consentNoticeVersion = consentNoticeVersion
  }
  if (photoFile?.uri) {
    const uploaded = await upload('avatar', photoFile)
    body.photoFileId = uploaded.id
    photo = { id: uploaded.id, uri: photoFile.uri }
  }
  // A server from before these fields were added refuses them as unknown: save the rest.
  for (;;) {
    try {
      return adopt(await api.patch<MeView>('patient/me', body))
    } catch (e) {
      const field = e instanceof ServiceError && e.code === 'invalid' ? e.field : undefined
      if (!field || !NEWER_FIELDS.includes(field) || !(field in body)) throw e
      delete body[field]
    }
  }
}

export function clearMe() {
  selfMemberId = null
  photo = null
}
