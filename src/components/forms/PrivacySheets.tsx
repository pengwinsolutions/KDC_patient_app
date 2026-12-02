/**
 * Live privacy controls from Settings: which doctors can see the patient's records (revoke any of
 * them: DELETE patient/record-access/:id), and the signed-in devices (sign one out: DELETE
 * me/sessions/:id).
 */
import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Div, P, Span } from '../primitives/index'
import { Button } from '../ui/Button'
import { SheetModal, StateBlock } from '../ui/Feedback'
import { Lock, ShieldCheck } from '../primitives/icons'
import { api } from '../../services/live/http'
import { atToDay } from '../../services/live/map'
import { errorMessage } from '../../services/errors'
import { showToast } from '../../store/toast'

export interface AccessGrant {
  id: number
  active: boolean
  expiresAt?: string | null
  doctor: { name: string; specialty?: string | null }
}

/** The doctors with access now, each with Revoke. */
export function DataSharingSheet({ memberId, onClose }: { memberId: string; onClose: () => void }) {
  const access = useQuery({
    queryKey: ['record-access', memberId],
    queryFn: () => api.get<{ grants: AccessGrant[] }>(`patient/members/${memberId}/record-access`),
  })
  const [busy, setBusy] = React.useState<number | null>(null)
  const grants = (access.data?.grants ?? []).filter((g) => g.active)
  const revoke = async (g: AccessGrant) => {
    if (busy !== null) return
    setBusy(g.id)
    try {
      await api.del(`patient/record-access/${g.id}`)
      showToast('Access revoked', 'success', `${g.doctor.name} can no longer see your records`)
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
                  {[g.doctor.specialty, g.expiresAt ? `Access until ${atToDay(g.expiresAt)}` : null].filter(Boolean).join(' · ')}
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
