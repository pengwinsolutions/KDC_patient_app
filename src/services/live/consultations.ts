/**
 * The patient's side of a consultation on the backend: the waiting room polls the session,
 * joining marks the patient as present and returns the call credentials, leaving clears it.
 * The call itself runs on VideoSDK (src/call).
 */
import { api } from './http'

export interface SessionView {
  code: string
  appointmentCode: string
  mode: 'video' | 'audio' | 'clinic'
  state: 'waiting' | 'live' | 'dropped' | 'ended'
  appointmentStatus: string
  scheduledAt: string
  patientInRoom: boolean
  doctorJoined: boolean
  startedAt: string | null
  endedAt: string | null
  /** 'doctor' | 'system' (e.g. the doctor-late refund) | 'admin'. */
  endedBy?: string | null
  /** Why it ended when the doctor didn't end it (e.g. "The doctor did not join"). */
  endReason?: string | null
  patientJoinedAt?: string | null
  patientLeftAt?: string | null
  /** Changes if KDC+ gives the visit to another doctor while the patient waits. */
  doctorCode?: string
  /** The doctor hasn't joined a few minutes past the start: the patient may reschedule for free. */
  doctorLate?: boolean
  paymentStatus?: string
  /** Cancelled or missed: who, why, and the refund (rupees). */
  cancellation?: { by: string | null; reason: string | null; at: string | null; lateFee: number | string | null; refundAmount: number | string | null } | null
  elapsedSeconds: number | null
}

/**
 * What the app needs to join the call: one person, one consultation's room. The app joins
 * VideoSDK rooms (roomId = the VideoSDK room/meeting id); any other provider counts as calls not
 * being set up.
 */
export interface MediaCredentials {
  provider: 'livekit' | 'videosdk' | (string & {})
  url: string
  roomId: string
  token: string
  expiresAt: string
  participantId?: string
  mode?: 'video' | 'audio'
}

/** The credentials, when the app can join a call with them (VideoSDK); otherwise null. */
export const callableMedia = (media: MediaCredentials | null | undefined): MediaCredentials | null =>
  media && media.provider === 'videosdk' && media.roomId && media.token ? media : null

export interface JoinResult {
  session: SessionView
  /** null until calls are set up on the server (Admin → Settings → Integrations). */
  media: MediaCredentials | null
  mediaUnavailableReason: string | null
}

/** Tells the server the call dropped or came back (shown to the doctor and on the admin monitor). */
export const reportConnection = (code: string, event: 'dropped' | 'reconnected') =>
  api.post(`patient/consultations/${encodeURIComponent(code)}/connection`, { event })

/** How often a call-quality sample is sent while the doctor is on the call (as the doctor app does). */
export const QUALITY_SAMPLE_MS = 45_000

export type StreamStats = { rtt?: number; totalPackets?: number; packetsLost?: number }
export type PacketCount = { lost: number; total: number }

/**
 * One call-quality sample from the SDK's stats for the doctor's incoming streams: packet loss since the
 * previous sample (the counters are cumulative) and the round-trip time. Null when there's nothing to
 * measure yet. The same sum as the doctor app's CallRoom.
 */
export function qualitySample(prev: PacketCount | null, stats: StreamStats[]): { sample: { packetLossPct: number; latencyMs: number } | null; count: PacketCount } {
  const num = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0)
  const count = stats.reduce((c, x) => ({ lost: c.lost + num(x.packetsLost), total: c.total + num(x.totalPackets) }), { lost: 0, total: 0 })
  // A counter that went down (a stream restarted) starts a fresh window.
  const base = prev && count.total >= prev.total && count.lost >= prev.lost ? prev : { lost: 0, total: 0 }
  const lost = count.lost - base.lost
  const total = count.total - base.total
  const rtts = stats.map((x) => num(x.rtt)).filter((r) => r > 0)
  if (total <= 0 && !rtts.length) return { sample: null, count }
  const packetLossPct = total > 0 ? Math.min(100, Math.round((lost / (total + lost)) * 10000) / 100) : 0
  const latencyMs = rtts.length ? Math.min(10000, Math.round(Math.max(...rtts))) : 0
  return { sample: { packetLossPct, latencyMs }, count }
}

export const reportQuality = (code: string, sample: { packetLossPct: number; latencyMs: number }) =>
  api.post(`patient/consultations/${encodeURIComponent(code)}/quality`, sample)

export const getSession = (code: string) => api.get<SessionView>(`patient/consultations/${encodeURIComponent(code)}`)

export const joinSession = (code: string) => api.post<JoinResult>(`patient/consultations/${encodeURIComponent(code)}/join`, {})

export const leaveSession = (code: string) => api.post(`patient/consultations/${encodeURIComponent(code)}/leave`, {})
