/**
 * What the waiting room says about a consultation, from the session the server returns
 * (GET /patient/consultations/:code): the status chip, and — once it is over without a
 * consultation (cancelled, missed) — why, and what is refunded.
 */
import type { SessionView } from '../services/live/consultations'

export type ChipTone = 'brand' | 'success' | 'critical' | 'caution' | 'neutral' | 'info'

/** Cancelled or marked as missed: there is no consultation to wait for or rate. */
export const isClosed = (s: Pick<SessionView, 'appointmentStatus'> | undefined | null) =>
  Boolean(s && (s.appointmentStatus === 'cancelled' || s.appointmentStatus === 'no_show'))

const refundOf = (s: Pick<SessionView, 'cancellation'>) => Number(s.cancellation?.refundAmount ?? 0)

export function sessionChip(s: SessionView | undefined | null): { label: string; tone: ChipTone } {
  if (!s) return { label: 'Scheduled', tone: 'neutral' }
  if (s.appointmentStatus === 'cancelled') return refundOf(s) > 0 ? { label: 'Cancelled · Refunded', tone: 'critical' } : { label: 'Cancelled', tone: 'critical' }
  if (s.appointmentStatus === 'no_show') return { label: 'Missed', tone: 'critical' }
  if (s.appointmentStatus === 'completed') return { label: 'Completed', tone: 'success' }
  if (s.state === 'ended') return { label: 'Call ended', tone: 'neutral' }
  if (s.state === 'dropped') return { label: 'Reconnecting', tone: 'caution' }
  if (s.state === 'live') return { label: 'In progress', tone: 'success' }
  if (s.patientInRoom) return { label: 'In waiting room', tone: 'brand' }
  return { label: 'Scheduled', tone: 'neutral' }
}

/** The consultation got a new time (by the doctor or KDC+) while the patient was in the room they joined for `joinedFor`. */
export const movedWhileWaiting = (s: Pick<SessionView, 'appointmentStatus' | 'scheduledAt'> | undefined | null, joinedFor: string | null) =>
  Boolean(s && joinedFor && s.appointmentStatus === 'confirmed' && Date.parse(s.scheduledAt) !== Date.parse(joinedFor))

const DOCTOR_LATE = 'The doctor did not join'
const BY: Record<string, string> = { patient: 'You cancelled it', doctor: 'The doctor cancelled it', admin: 'KDC+ cancelled it', system: 'KDC+ cancelled it' }

/** Why a closed consultation ended, and the refund; null while it is open or once completed. */
export function consultOutcome(s: SessionView | undefined | null, doctorName: string, doctorLateMinutes = 15): { title: string; body: string; refund: number | null } | null {
  if (!s || !isClosed(s)) return null
  const refund = refundOf(s)
  const refundText =
    refund > 0
      ? ` ₹${refund} is being refunded to your original payment method. Banks usually take 5–7 working days to show it.`
      : s.paymentStatus === 'refunded'
        ? ' Your payment is being refunded to your original payment method.'
        : ''
  if (s.appointmentStatus === 'no_show') {
    return {
      title: 'Marked as missed',
      body: `${doctorName} waited, but you didn’t join, so this consultation was marked as missed.${refundText} If you think this is a mistake, contact support.`,
      refund: refund || null,
    }
  }
  const reason = s.cancellation?.reason ?? s.endReason
  if (reason === DOCTOR_LATE) {
    return {
      title: `${doctorName} didn’t join in time`,
      body: `We cancelled this consultation because the doctor didn’t join within ${doctorLateMinutes} minutes of the start time.${refundText}`,
      refund: refund || null,
    }
  }
  const who = BY[s.cancellation?.by ?? ''] ?? 'It was cancelled'
  return { title: 'This consultation was cancelled', body: `${who}${reason ? `: ${reason.replace(/\.$/, '')}` : ''}.${refundText}`, refund: refund || null }
}
