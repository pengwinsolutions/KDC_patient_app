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

export const getSession = (code: string) => api.get<SessionView>(`patient/consultations/${encodeURIComponent(code)}`)

export const joinSession = (code: string) => api.post<JoinResult>(`patient/consultations/${encodeURIComponent(code)}/join`, {})

export const leaveSession = (code: string) => api.post(`patient/consultations/${encodeURIComponent(code)}/leave`, {})
