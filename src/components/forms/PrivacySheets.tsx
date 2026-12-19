/**
 * Live privacy controls from Settings: which doctors can see the patient's records (revoke any of
 * them: DELETE patient/record-access/:id), the signed-in devices (sign one out: DELETE
 * me/sessions/:id), the nominee (patient/me/nominee), the consents given (patient/me/consents) and the
 * guardian's ID check (patient/me/identity-check).
 */
import React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Div, P, Span } from '../primitives/index'
import { Button } from '../ui/Button'
import { Banner, SheetModal, StateBlock } from '../ui/Feedback'
import { FilterChip } from '../ui/Display'
import { Field } from '../ui/Inputs'
import { Camera, FileCheck, Image as ImageIcon, Lock, ShieldCheck, Users } from '../primitives/icons'
import { services } from '../../services'
import type { PickedFile, PickResult } from '../../services/documents'
import { api, upload } from '../../services/live/http'
import { atToDay } from '../../services/live/map'
import { errorMessage, ServiceError } from '../../services/errors'
import { formatMobile, nomineeSchema, normalizeMobile, type NomineeForm } from '../../validation/schemas'
import { FormInput } from './Fields'
import { useFamily } from '../../store/family'
import { showToast } from '../../store/toast'

export interface AccessGrant {
  id: number
  active: boolean
  expiresAt?: string | null
  doctor: { name: string; specialty?: string | null }
}

/** The doctors with access now to the patient's or a family member's records, each with Revoke. */
export function DataSharingSheet({ memberId, onClose }: { memberId: string; onClose: () => void }) {
  const members = useFamily((s) => s.members)
  // The family list has the account holder first; until it loads, show at least theirs.
  const people = members.length ? members : [{ id: memberId, name: '', primary: true }]
  const access = useQuery({
    queryKey: ['record-access', ...people.map((m) => m.id)],
    queryFn: () =>
      Promise.all(
        people.map(async (m) => {
          const { grants } = await api.get<{ grants: AccessGrant[] }>(`patient/members/${m.id}/record-access`)
          return grants.filter((g) => g.active).map((g) => ({ ...g, whose: m.primary ? 'Your records' : `${m.name}’s records` }))
        }),
      ),
  })
  const [busy, setBusy] = React.useState<number | null>(null)
  const grants = (access.data ?? []).flat()
  const revoke = async (g: AccessGrant & { whose: string }) => {
    if (busy !== null) return
    setBusy(g.id)
    try {
      await api.del(`patient/record-access/${g.id}`)
      showToast('Access revoked', 'success', `${g.doctor.name} can no longer see ${g.whose.replace(/^Your/, 'your')}`)
      await access.refetch()
    } catch (e) {
      showToast(errorMessage(e, 'We could not revoke access. Please try again.'), 'critical')
    } finally {
      setBusy(null)
    }
  }
  return (
    <SheetModal visible onClose={onClose} title="Data sharing" subtitle="Doctors you consulted can see your records for a while afterwards. You can stop that at any time.">
      {access.isPending ? (
        <P className="py-4 text-body-sm text-ink-500">Loading…</P>
      ) : access.isError ? (
        <StateBlock compact icon={<Lock className="h-[24px] w-[24px]" strokeWidth={1.9} />} title="Couldn’t load who has access" body={errorMessage(access.error)} primary={<Button variant="secondary" onClick={() => void access.refetch()}>Try again</Button>} />
      ) : grants.length === 0 ? (
        <StateBlock compact icon={<Lock className="h-[24px] w-[24px]" strokeWidth={1.9} />} title="No doctor currently has access" />
      ) : (
        <Div className="gap-2.5 pb-2">
          {grants.map((g) => (
            <Div key={g.id} className="flex-row items-center gap-3 rounded-tile bg-ink-50 px-3.5 py-3">
              <Div className="min-w-0 flex-1">
                <P className="truncate text-body font-semibold text-ink-900">{g.doctor.name}</P>
                <P className="truncate text-caption text-ink-500">
                  {[g.whose, g.doctor.specialty, g.expiresAt ? `Access until ${atToDay(g.expiresAt)}` : null].filter(Boolean).join(' · ')}
                </P>
              </Div>
              <Button variant="tertiary" className="!w-auto !text-critical-600" loading={busy === g.id} onClick={() => void revoke(g)}>
                Revoke
              </Button>
            </Div>
          ))}
        </Div>
      )}
    </SheetModal>
  )
}

export interface DeviceSession {
  id: number
  platform: string | null
  appVersion?: string | null
  lastUsedAt?: string | null
  current: boolean
}

const deviceName = (s: DeviceSession) => (s.platform ? `${s.platform.charAt(0).toUpperCase()}${s.platform.slice(1)}` : 'Web or unknown device')

/** The signed-in devices; any other than this one can be signed out. */
export function DevicesSheet({ onClose }: { onClose: () => void }) {
  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => api.get<DeviceSession[]>('me/sessions') })
  const [busy, setBusy] = React.useState<number | null>(null)
  const signOut = async (s: DeviceSession) => {
    if (busy !== null) return
    setBusy(s.id)
    try {
      await api.del(`me/sessions/${s.id}`)
      showToast('Device signed out', 'success')
      await sessions.refetch()
    } catch (e) {
      showToast(errorMessage(e, 'We could not sign that device out. Please try again.'), 'critical')
    } finally {
      setBusy(null)
    }
  }
  return (
    <SheetModal visible onClose={onClose} title="Signed-in devices" subtitle="Sign out any device you don’t recognise.">
      {sessions.isPending ? (
        <P className="py-4 text-body-sm text-ink-500">Loading…</P>
      ) : sessions.isError ? (
        <StateBlock compact icon={<ShieldCheck className="h-[24px] w-[24px]" strokeWidth={1.9} />} title="Couldn’t load your devices" body={errorMessage(sessions.error)} primary={<Button variant="secondary" onClick={() => void sessions.refetch()}>Try again</Button>} />
      ) : (
        <Div className="gap-2.5 pb-2">
          {(sessions.data ?? []).map((s) => (
            <Div key={s.id} className="flex-row items-center gap-3 rounded-tile bg-ink-50 px-3.5 py-3">
              <Div className="min-w-0 flex-1">
                <P className="truncate text-body font-semibold text-ink-900">
                  {deviceName(s)}
                  {s.current ? <Span className="text-caption font-semibold text-vital-700"> · This device</Span> : null}
                </P>
                <P className="truncate text-caption text-ink-500">{[s.appVersion ? `App ${s.appVersion}` : null, s.lastUsedAt ? `Last used ${atToDay(s.lastUsedAt)}` : null].filter(Boolean).join(' · ')}</P>
              </Div>
              {!s.current && (
                <Button variant="tertiary" className="!w-auto !text-critical-600" loading={busy === s.id} onClick={() => void signOut(s)}>
                  Sign out
                </Button>
              )}
            </Div>
          ))}
        </Div>
      )}
    </SheetModal>
  )
}

export interface Nominee {
  name: string
  relation: string
  mobile: string
  email: string | null
  updatedAt: string
}

const NO_NOMINEE: NomineeForm = { name: '', relation: '', mobile: '', email: '' }

/** The person who can act on the patient's data rights: view, add or edit, remove. */
export function NomineeSheet({ onClose }: { onClose: () => void }) {
  const client = useQueryClient()
  const query = useQuery({ queryKey: ['nominee'], queryFn: () => api.get<Nominee | null>('patient/me/nominee') })
  const nominee = query.data
  const [mode, setMode] = React.useState<'view' | 'edit' | 'remove'>('view')
  const [removing, setRemoving] = React.useState(false)
  const { control, handleSubmit, reset, setError, formState } = useForm<NomineeForm>({ resolver: zodResolver(nomineeSchema), defaultValues: NO_NOMINEE })
  const ready = query.isSuccess
  const editing = ready && (!nominee || mode === 'edit')

  const edit = () => {
    if (nominee) reset({ name: nominee.name, relation: nominee.relation, mobile: normalizeMobile(nominee.mobile), email: nominee.email ?? '' })
    setMode('edit')
  }
  const save = handleSubmit(async (form) => {
    try {
      const saved = await api.put<Nominee>('patient/me/nominee', { name: form.name, relation: form.relation, mobile: normalizeMobile(form.mobile), email: form.email || null })
      client.setQueryData(['nominee'], saved)
      setMode('view')
      showToast('Nominee saved', 'success')
    } catch (e) {
      if (e instanceof ServiceError && e.field && e.field in form) setError(e.field as keyof NomineeForm, { message: e.message })
      showToast(errorMessage(e, 'We could not save your nominee. Please try again.'), 'critical')
    }
  })
  const remove = async () => {
    setRemoving(true)
    try {
      await api.del('patient/me/nominee')
      client.setQueryData(['nominee'], null)
      reset(NO_NOMINEE)
      setMode('view')
      showToast('Nominee removed', 'success')
    } catch (e) {
      showToast(errorMessage(e, 'We could not remove your nominee. Please try again.'), 'critical')
    } finally {
      setRemoving(false)
    }
  }

  return (
    <SheetModal
      visible
      onClose={onClose}
      title="Nominee"
      subtitle="A nominee can exercise your data rights if you die or can’t act for yourself."
      footer={
        editing ? (
          <Button loading={formState.isSubmitting} onClick={save}>Save nominee</Button>
        ) : ready && mode === 'remove' ? (
          <Div className="gap-2.5">
            <Button variant="danger" loading={removing} onClick={() => void remove()}>Yes, remove</Button>
            <Button variant="tertiary" disabled={removing} onClick={() => setMode('view')}>Keep nominee</Button>
          </Div>
        ) : ready ? (
          <Div className="gap-2.5">
            <Button variant="secondary" onClick={edit}>Edit nominee</Button>
            <Button variant="text" className="!text-critical-600" onClick={() => setMode('remove')}>Remove nominee</Button>
          </Div>
        ) : undefined
      }
    >
      {query.isPending ? (
        <P className="py-4 text-body-sm text-ink-500">Loading…</P>
      ) : query.isError ? (
        <StateBlock compact icon={<Users className="h-[24px] w-[24px]" strokeWidth={1.9} />} title="Couldn’t load your nominee" body={errorMessage(query.error)} primary={<Button variant="secondary" onClick={() => void query.refetch()}>Try again</Button>} />
      ) : editing ? (
        <Div className="gap-4 pb-2">
          <FormInput control={control} name="name" label="Full name" required placeholder="As per government ID" />
          <FormInput control={control} name="relation" label="Relationship to you" required placeholder="Spouse, son, friend…" />
          <FormInput control={control} name="mobile" mobile label="Mobile number" required placeholder="98490 42187" />
          <FormInput control={control} name="email" label="Email address" hint="Optional" placeholder="you@example.com" inputMode="email" autoCapitalize="none" />
        </Div>
      ) : mode === 'remove' ? (
        <P className="pb-2 text-body leading-[21px] text-ink-700">Remove {nominee?.name} as your nominee? They will no longer be able to act on your data rights.</P>
      ) : nominee ? (
        <Div className="mb-2 rounded-tile bg-ink-50 px-3.5 py-3">
          <P className="text-body font-semibold text-ink-900">{nominee.name}</P>
          <P className="text-caption text-ink-500">{[nominee.relation, formatMobile(nominee.mobile), nominee.email].filter(Boolean).join(' · ')}</P>
        </Div>
      ) : null}
    </SheetModal>
  )
}

export interface ConsentRecord {
  kind: 'health_data' | 'guardian'
  memberName: string | null
  noticeVersion: string | null
  givenAt: string
}

/** Every consent given on this account, newest first. */
export function ConsentsSheet({ onClose }: { onClose: () => void }) {
  const consents = useQuery({ queryKey: ['consents'], queryFn: () => api.get<ConsentRecord[]>('patient/me/consents') })
  return (
    <SheetModal visible onClose={onClose} title="Your consents" subtitle="What you agreed to, and when.">
      {consents.isPending ? (
        <P className="py-4 text-body-sm text-ink-500">Loading…</P>
      ) : consents.isError ? (
        <StateBlock compact icon={<FileCheck className="h-[24px] w-[24px]" strokeWidth={1.9} />} title="Couldn’t load your consents" body={errorMessage(consents.error)} primary={<Button variant="secondary" onClick={() => void consents.refetch()}>Try again</Button>} />
      ) : consents.data.length === 0 ? (
        <StateBlock compact icon={<FileCheck className="h-[24px] w-[24px]" strokeWidth={1.9} />} title="No consents recorded" />
      ) : (
        <Div className="gap-2.5 pb-2">
          {consents.data.map((c, i) => (
            <Div key={`${i}-${c.givenAt}`} className="rounded-tile bg-ink-50 px-3.5 py-3">
              <P className="text-body font-semibold text-ink-900">
                {c.kind === 'guardian' ? `Storing ${c.memberName ?? 'a child'}’s health information, as parent or guardian` : 'Storing your health information for your care'}
              </P>
              <P className="text-caption text-ink-500">{[`Given ${atToDay(c.givenAt)}`, c.noticeVersion ? `Notice version ${c.noticeVersion}` : null].filter(Boolean).join(' · ')}</P>
            </Div>
          ))}
        </Div>
      )}
    </SheetModal>
  )
}

export interface IdentityCheck {
  status: 'none' | 'pending' | 'approved' | 'rejected'
  rejectReason: string | null
  /** There's a child in the family and no approved check. */
  needed: boolean
}

const ID_DOCUMENTS = [
  { id: 'aadhaar_masked', label: 'Aadhaar (first 8 digits hidden)' },
  { id: 'pan', label: 'PAN card' },
  { id: 'passport', label: 'Passport' },
  { id: 'driving_licence', label: 'Driving licence' },
  { id: 'voter_id', label: 'Voter ID' },
]

export const useIdentityCheck = (enabled = true) =>
  useQuery({ queryKey: ['identity-check'], queryFn: () => api.get<IdentityCheck>('patient/me/identity-check'), enabled })

/** The ID that shows the person consenting for a child is an adult: its status, and sending one. */
export function IdentityCheckSheet({ onClose }: { onClose: () => void }) {
  const client = useQueryClient()
  const check = useIdentityCheck()
  const [document, setDocument] = React.useState('')
  const [file, setFile] = React.useState<PickedFile | null>(null)
  const [sending, setSending] = React.useState(false)
  const status = check.data?.status
  const asking = status === 'none' || status === 'rejected'

  // shortcut: photos only, the app has no PDF picker; offer PDF here (the server takes it) once one is installed.
  const pick = async (from: () => Promise<PickResult>) => {
    const result = await from()
    if (result.status === 'denied') showToast('Allow camera and photo access in Settings', 'caution')
    else if (result.status === 'error') showToast(result.message, 'critical')
    else if (result.status === 'picked') setFile(result.file)
  }
  const submit = async () => {
    if (!document || !file || sending) return
    setSending(true)
    try {
      const { id } = await upload('identity_document', file)
      client.setQueryData(['identity-check'], await api.post<IdentityCheck>('patient/me/identity-check', { document, fileId: id }))
      showToast('ID sent', 'success')
    } catch (e) {
      showToast(errorMessage(e, 'We could not send your ID. Please try again.'), 'critical')
      // 409: it was already sent or verified, e.g. from another phone.
      if (e instanceof ServiceError && e.code === 'conflict') void check.refetch()
    } finally {
      setSending(false)
    }
  }

  return (
    <SheetModal
      visible
      onClose={sending ? undefined : onClose}
      title="Verify your ID"
      subtitle="We check that the person consenting for a child is an adult. Send a photo of one ID. We delete it as soon as it is checked."
      footer={asking ? <Button loading={sending} disabled={!document || !file} onClick={() => void submit()}>Send for checking</Button> : undefined}
    >
      {check.isPending ? (
        <P className="py-4 text-body-sm text-ink-500">Loading…</P>
      ) : check.isError ? (
        <StateBlock compact icon={<ShieldCheck className="h-[24px] w-[24px]" strokeWidth={1.9} />} title="Couldn’t load your ID check" body={errorMessage(check.error)} primary={<Button variant="secondary" onClick={() => void check.refetch()}>Try again</Button>} />
      ) : status === 'pending' ? (
        <StateBlock compact icon={<ShieldCheck className="h-[24px] w-[24px]" strokeWidth={1.9} />} title="Your ID is being checked" body="We will notify you when it is done." />
      ) : status === 'approved' ? (
        <StateBlock compact icon={<ShieldCheck className="h-[24px] w-[24px]" strokeWidth={1.9} />} title="Your ID is verified" />
      ) : (
        <Div className="gap-4 pb-2">
          {status === 'rejected' ? (
            <Banner tone="critical" title="Your ID was not accepted" body={check.data.rejectReason ?? undefined} />
          ) : (
            <P className="text-body-sm text-ink-500">You have not sent an ID yet.</P>
          )}
          <Field label="Document" required>
            <Div className="flex-row flex-wrap gap-2">
              {ID_DOCUMENTS.map((d) => (
                <FilterChip key={d.id} active={document === d.id} onClick={() => !sending && setDocument(d.id)}>
                  {d.label}
                </FilterChip>
              ))}
            </Div>
          </Field>
          <Field label="Photo of the ID" required hint={file ? `${file.name} · ${file.size}` : undefined}>
            <Div className="flex-row gap-2.5">
              <Div className="flex-1">
                <Button variant="tertiary" size="sm" disabled={sending} icon={<Camera className="h-[15px] w-[15px] text-ink-700" strokeWidth={2.2} />} onClick={() => void pick(services.documents.pickFromCamera)}>
                  Take a photo
                </Button>
              </Div>
              <Div className="flex-1">
                <Button variant="tertiary" size="sm" disabled={sending} icon={<ImageIcon className="h-[15px] w-[15px] text-ink-700" strokeWidth={2.2} />} onClick={() => void pick(services.documents.pickFromGallery)}>
                  From gallery
                </Button>
              </Div>
            </Div>
          </Field>
        </Div>
      )}
    </SheetModal>
  )
}
