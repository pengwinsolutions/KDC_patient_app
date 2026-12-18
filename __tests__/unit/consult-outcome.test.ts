/** The waiting room's status chip and outcome, from the session the server returns. */
import { consultOutcome, isClosed, movedWhileWaiting, sessionChip } from '../../src/domain/consultOutcome'
import type { SessionView } from '../../src/services/live/consultations'

const base: SessionView = {
  code: 'KDC-CN-1',
  appointmentCode: 'KDC-AP-1',
  mode: 'video',
  state: 'waiting',
  appointmentStatus: 'confirmed',
  scheduledAt: '2026-11-27T05:00:00Z',
  patientInRoom: false,
  doctorJoined: false,
  startedAt: null,
  endedAt: null,
  elapsedSeconds: null,
  cancellation: null,
}

test('the doctor-late refund: cancelled, refunded, and why', () => {
  const s: SessionView = {
    ...base,
    state: 'ended',
    appointmentStatus: 'cancelled',
    endedBy: 'system',
    endReason: 'The doctor did not join',
    paymentStatus: 'refunded',
    cancellation: { by: 'system', reason: 'The doctor did not join', at: '2026-11-27T05:22:40Z', lateFee: null, refundAmount: '349.00' },
  }
  expect(isClosed(s)).toBe(true)
  expect(sessionChip(s)).toEqual({ label: 'Cancelled · Refunded', tone: 'critical' })
  const o = consultOutcome(s, 'Dr. Sravani Kumar', 15)!
  expect(o.title).toBe('Dr. Sravani Kumar didn’t join in time')
  expect(o.body).toMatch(/within 15 minutes of the start time\. ₹349 is being refunded to your original payment method\. Banks usually take 5–7 working days/)
  expect(o.refund).toBe(349)
})

test('other cancellations and a missed consultation', () => {
  const byDoctor: SessionView = { ...base, state: 'ended', appointmentStatus: 'cancelled', cancellation: { by: 'doctor', reason: 'Cancelled by the doctor', at: null, lateFee: null, refundAmount: 500 } }
  expect(consultOutcome(byDoctor, 'Dr. A')).toMatchObject({ title: 'This consultation was cancelled', body: 'The doctor cancelled it: Cancelled by the doctor. ₹500 is being refunded to your original payment method. Banks usually take 5–7 working days to show it.' })
  const missed: SessionView = { ...base, state: 'ended', appointmentStatus: 'no_show', cancellation: { by: 'doctor', reason: 'Patient did not join', at: null, lateFee: null, refundAmount: null } }
  expect(sessionChip(missed).label).toBe('Missed')
  expect(consultOutcome(missed, 'Dr. A')).toMatchObject({ title: 'Marked as missed', refund: null })
  expect(consultOutcome(missed, 'Dr. A')!.body).not.toMatch(/refund/)
})

test('open and completed consultations have no outcome; the chip follows the session', () => {
  expect(consultOutcome(base, 'Dr. A')).toBeNull()
  expect(sessionChip(undefined).label).toBe('Scheduled')
  expect(sessionChip({ ...base, patientInRoom: true }).label).toBe('In waiting room')
  expect(sessionChip({ ...base, state: 'live', appointmentStatus: 'in_progress' }).label).toBe('In progress')
  expect(sessionChip({ ...base, state: 'dropped', appointmentStatus: 'in_progress' }).label).toBe('Reconnecting')
  expect(sessionChip({ ...base, state: 'ended', appointmentStatus: 'in_progress' }).label).toBe('Call ended')
  const done = { ...base, state: 'ended' as const, appointmentStatus: 'completed' }
  expect(sessionChip(done).label).toBe('Completed')
  expect(consultOutcome(done, 'Dr. A')).toBeNull()
})

test('a new time set by the doctor closes the room joined for the old one; joining or a late poll doesn’t', () => {
  const joined = '2026-11-27T05:00:00Z'
  expect(movedWhileWaiting({ ...base, scheduledAt: '2026-11-28T05:00:00Z' }, joined)).toBe(true)
  expect(movedWhileWaiting({ ...base, appointmentStatus: 'waiting' }, joined)).toBe(false)
  expect(movedWhileWaiting({ ...base, scheduledAt: '2026-11-27T05:00:00.000Z' }, joined)).toBe(false)
  // Joined for the new time while an old poll is still cached.
  expect(movedWhileWaiting({ ...base, appointmentStatus: 'waiting' }, '2026-11-28T05:00:00Z')).toBe(false)
  expect(movedWhileWaiting({ ...base, scheduledAt: '2026-11-28T05:00:00Z' }, null)).toBe(false)
})
