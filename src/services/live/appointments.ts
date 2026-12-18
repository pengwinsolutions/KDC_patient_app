/**
 * The patient's appointments on the backend. Server views are mapped into the app's
 * Appointment type (id = the appointment code). Unpaid holds aren't shown: they become
 * appointments once paid, and lapse otherwise.
 */
import type { Appointment, AppointmentFeedback, ConsultMode } from '../../types'
import { formatAppointmentDate, from24h, fromIso, to24h, toIso, type CalendarDate } from '../../domain/schedule'
import { mergeCatalog, useCatalog } from '../../store/catalog'
import { NO_DOCTOR } from '../../store/catalog'
import { allRows, api } from './http'
import { atToDay, atToTime, num } from './map'
import { photoUrl } from './doctors'

export interface AppointmentView {
  code: string
  status: 'pending_payment' | 'requested' | 'confirmed' | 'waiting' | 'in_progress' | 'completed' | 'cancelled' | 'no_show'
  mode: ConsultMode
  date: string
  time: string
  endTime: string
  startsAt: string
  endsAt: string
  durationMin: number
  isFollowUp: boolean
  reason: string | null
  lateMinutes: number | null
  prescriptionCode: string | null
  /** The doctor ended the call and is finishing the notes / prescription. */
  awaitingNotes?: boolean
  cancellation: { by: string | null; reason: string | null; at: string | null; lateFee: number | null; refundAmount: number | null } | null
  doctor: { code: string; name: string; specialty: string | null; photoUrl: string | null; clinic: { name: string | null; address: string | null; city: string | null } | null } | null
  member: { id: number; name: string; relation: string } | null
  bill: { fee: number; platformFee: number; memberDiscount: number; discountLabel: string | null; total: number }
  paymentStatus: string
  paidVia: string | null
  holdExpiresAt: string | null
  paymentRequired: boolean
  feedback: { rating: number; tags: string[]; note: string | null } | null
  canCancel: boolean
  canReschedule: boolean
  doctorLate?: boolean
  canGiveFeedback: boolean
}

const STATUS: Record<AppointmentView['status'], Appointment['status']> = {
  pending_payment: 'confirmed',
  requested: 'confirmed',
  confirmed: 'confirmed',
  // The patient entered the waiting room early; the doctor hasn't started (see `waitingRoom`).
  waiting: 'confirmed',
  in_progress: 'in-progress',
  completed: 'completed',
  cancelled: 'cancelled',
  no_show: 'cancelled',
}

const BY: Record<string, string> = { patient: 'Cancelled by you', doctor: 'Cancelled by the doctor', admin: 'Cancelled by KDC+', system: 'Cancelled by KDC+' }

function cancelReason(v: AppointmentView): string | undefined {
  if (v.status === 'no_show') return 'Marked as not attended'
  if (v.status !== 'cancelled' || !v.cancellation) return undefined
  const who = BY[v.cancellation.by ?? ''] ?? 'Cancelled'
  const refund = num(v.cancellation.refundAmount)
  // The system's reason is the explanation (e.g. "The doctor did not join"); keep it beside the refund.
  const why = v.cancellation.by === 'system' && v.cancellation.reason ? `${v.cancellation.reason} · ` : ''
  return refund > 0 ? `${who} · ${why}₹${refund} refunded to source` : v.cancellation.reason ? `${who} · ${v.cancellation.reason}` : who
}

/** A doctor this patient has seen, known to the catalogue even if they've left the directory. */
function rememberDoctor(v: AppointmentView) {
  if (!v.doctor) return
  const existing = useCatalog.getState().doctors.find((d) => d.id === v.doctor!.code)
  if (existing) return
  mergeCatalog('doctors', [
    { ...NO_DOCTOR, id: v.doctor.code, name: v.doctor.name, specialty: v.doctor.specialty ?? '', photo: photoUrl(v.doctor.photoUrl), hospital: v.doctor.clinic?.name ?? '', locality: v.doctor.clinic?.city ?? '' },
  ])
}

export function toAppointment(v: AppointmentView): Appointment {
  rememberDoctor(v)
  const day = fromIso(v.date)
  const member = v.member
  const clinic = v.doctor?.clinic
  return {
    id: v.code,
    bookingId: v.code,
    doctorId: v.doctor?.code ?? '',
    mode: v.mode,
    date: formatAppointmentDate(day),
    dateIso: v.date,
    time: from24h(v.time),
    // Once the doctor has ended the call the visit is over for the patient, even while the notes are finished.
    status: v.awaitingNotes ? 'completed' : STATUS[v.status],
    prescriptionPending: v.awaitingNotes ? true : undefined,
    // The doctor has started and the call is still running: the patient can rejoin it.
    callLive: v.status === 'in_progress' && !v.awaitingNotes ? true : undefined,
    waitingRoom: v.status === 'waiting' ? true : undefined,
    fee: num(v.bill.fee),
    platformFee: num(v.bill.platformFee),
    discount: num(v.bill.memberDiscount),
    discountLabel: v.bill.discountLabel ?? undefined,
    location: v.mode === 'clinic' && clinic ? [clinic.name, clinic.address].filter(Boolean).join(', ') : undefined,
    for: member ? (member.relation === 'self' ? member.name : `${member.name} (${member.relation.charAt(0).toUpperCase()}${member.relation.slice(1)})`) : '',
    paidVia: v.paidVia ?? undefined,
    reason: cancelReason(v) ?? v.reason ?? undefined,
    cancelledOn: v.cancellation?.at ? `${atToDay(v.cancellation.at)}, ${atToTime(v.cancellation.at)}` : undefined,
    feedback: v.feedback ? { rating: v.feedback.rating, tags: v.feedback.tags, note: v.feedback.note ?? '' } : undefined,
    memberId: member ? String(member.id) : undefined,
    startsAt: v.startsAt,
    durationMin: v.durationMin,
    missed: v.status === 'no_show' ? true : undefined,
    paymentStatus: v.paymentStatus,
    refundAmount: v.cancellation?.refundAmount != null ? num(v.cancellation.refundAmount) : undefined,
    lateFee: v.cancellation?.lateFee != null ? num(v.cancellation.lateFee) : undefined,
    lateMinutes: v.lateMinutes ?? undefined,
    canCancel: v.canCancel,
    canReschedule: v.canReschedule,
    doctorLate: v.doctorLate,
    canGiveFeedback: v.canGiveFeedback,
    prescriptionCode: v.prescriptionCode ?? undefined,
    paymentRequired: v.status === 'pending_payment' && v.paymentRequired ? true : undefined,
    holdExpiresAt: v.status === 'pending_payment' ? v.holdExpiresAt ?? undefined : undefined,
  }
}

/** A hold that still holds its slot (pending_payment, not lapsed). */
const liveHold = (v: AppointmentView, now = Date.now()) => v.status === 'pending_payment' && (!v.holdExpiresAt || new Date(v.holdExpiresAt).getTime() > now)

async function scope(name: 'upcoming' | 'completed' | 'cancelled'): Promise<AppointmentView[]> {
  return allRows((p) => api.get<{ rows: AppointmentView[]; total?: number }>(p), 'patient/appointments', { scope: name })
}

/**
 * Everything the appointments tab shows: upcoming, completed, cancelled and missed. A slot still
 * held for payment shows too (with Pay now and Cancel), so a hold left behind by a closed app can
 * be paid or released; it counts toward the server's limit of open holds. Lapsed holds are left out,
 * also once the server has cancelled them: nothing was booked or paid.
 */
export async function listAppointments(): Promise<Appointment[]> {
  const [upcoming, completed, cancelled] = await Promise.all([scope('upcoming'), scope('completed'), scope('cancelled')])
  return [...upcoming.filter((v) => v.status !== 'pending_payment' || liveHold(v)), ...completed, ...cancelled.filter((v) => !(v.status === 'cancelled' && v.paymentStatus === 'unpaid'))].map(toAppointment)
}

/**
 * The patient's own unpaid hold (or free, already confirmed booking) on this slot, if any. The server takes no Idempotency-Key for
 * appointments, so after a hold call whose answer was lost (or a "slot taken" reply caused by the
 * patient's own earlier hold) checkout reuses that hold instead of failing.
 */
export async function findOwnHold(doctorCode: string, date: CalendarDate, time: string): Promise<AppointmentView | null> {
  const iso = toIso(date)
  const hhmm = to24h(time)
  const rows = await scope('upcoming')
  // A free booking (follow-up, KDC+ Plus) is confirmed at once, so a lost answer leaves a confirmed, waived one.
  const own = (v: AppointmentView) => liveHold(v) || (v.status === 'confirmed' && v.paymentStatus === 'waived' && !v.paymentRequired)
  return rows.find((v) => own(v) && v.doctor?.code === doctorCode && v.date === iso && v.time.slice(0, 5) === hhmm.slice(0, 5)) ?? null
}

export async function getAppointment(code: string): Promise<Appointment> {
  return toAppointment(await api.get<AppointmentView>(`patient/appointments/${encodeURIComponent(code)}`))
}

export interface CancelQuote {
  free: boolean
  freeUntil: string
  lateFee: number
  refundAmount: number | null
}

export async function cancellationQuote(code: string): Promise<CancelQuote> {
  const q = await api.get<CancelQuote>(`patient/appointments/${encodeURIComponent(code)}/cancellation`)
  return { ...q, lateFee: num(q.lateFee), refundAmount: q.refundAmount === null ? null : num(q.refundAmount) }
}

export async function cancelAppointment(code: string, reason?: string): Promise<Appointment> {
  return toAppointment(await api.post<AppointmentView>(`patient/appointments/${encodeURIComponent(code)}/cancel`, reason ? { reason } : {}))
}

export async function rescheduleAppointment(code: string, date: CalendarDate, time: string): Promise<Appointment> {
  return toAppointment(await api.post<AppointmentView>(`patient/appointments/${encodeURIComponent(code)}/reschedule`, { date: toIso(date), time: to24h(time) }))
}

export async function sendFeedback(code: string, f: AppointmentFeedback): Promise<void> {
  await api.post(`patient/appointments/${encodeURIComponent(code)}/feedback`, { rating: f.rating, tags: f.tags, ...(f.note.trim() ? { note: f.note.trim() } : {}) })
}

/** Holds a slot for payment (the consultation hold of checkout). */
export async function holdAppointment(body: { doctorCode: string; memberId: number; mode: ConsultMode; date: CalendarDate; time: string; reason?: string }): Promise<AppointmentView> {
  return api.post<AppointmentView>('patient/appointments', {
    doctorCode: body.doctorCode,
    memberId: body.memberId,
    mode: body.mode,
    date: toIso(body.date),
    time: to24h(body.time),
    ...(body.reason ? { reason: body.reason } : {}),
  })
}

/** What the server will charge for a booking (POST patient/appointments/price), before anything is held. */
export interface ConsultPrice {
  fee: number
  platformFee: number
  memberDiscount: number
  discountLabel: string | null
  isFollowUp: boolean
  /** A KDC+ Plus member's free consultation (no payment step). */
  memberFree?: boolean
  total: number
  free: boolean
}

export async function priceAppointment(body: { doctorCode: string; memberId: number; mode: ConsultMode; date: CalendarDate; time: string }): Promise<ConsultPrice> {
  const p = await api.post<ConsultPrice>('patient/appointments/price', {
    doctorCode: body.doctorCode,
    memberId: body.memberId,
    mode: body.mode,
    date: toIso(body.date),
    time: to24h(body.time),
  })
  return { ...p, fee: num(p.fee), platformFee: num(p.platformFee), memberDiscount: num(p.memberDiscount), total: num(p.total) }
}
