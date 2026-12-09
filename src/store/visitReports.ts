import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { DocumentRow } from '../services/live/records'
import type { PickedFile } from '../services/documents'
import { persistStorage } from './storage'

/** A report picked during booking, uploaded once the appointment is confirmed. */
export interface PendingReport {
  key: string
  title: string
  kind: DocumentRow['kind']
  /** A new photo or scan to upload… */
  file?: PickedFile
  /** …or a document already in the health records. */
  documentId?: number
}

/**
 * Reports chosen on the booking summary, for the booking being made (`for`: doctor and patient).
 * In memory only: picked photos are temporary files, and a booking abandoned for a while starts over.
 */
export const usePendingReports = create<{ for: string; items: PendingReport[] }>()(() => ({ for: '', items: [] }))

export function addPendingReport(forBooking: string, report: Omit<PendingReport, 'key'>) {
  usePendingReports.setState((s) => ({
    for: forBooking,
    items: [...(s.for === forBooking ? s.items : []), { ...report, key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` }],
  }))
}
export const removePendingReport = (key: string) => usePendingReports.setState((s) => ({ items: s.items.filter((r) => r.key !== key) }))
export const clearPendingReports = () => usePendingReports.setState({ for: '', items: [] })

/**
 * Until the server links reports to an appointment (older backend), the app remembers which
 * records documents the patient added for which appointment. Once the server supports it, these
 * are linked there and forgotten here.
 */
export const useVisitReportLinks = create<{ byAppt: Record<string, number[]> }>()(
  persist(() => ({ byAppt: {} as Record<string, number[]> }), { name: 'visit-report-links', storage: persistStorage }),
)

export const linkLocally = (code: string, documentId: number) =>
  useVisitReportLinks.setState((s) => ({ byAppt: { ...s.byAppt, [code]: [...new Set([...(s.byAppt[code] ?? []), documentId])] } }))
export const unlinkLocally = (code: string, documentId: number) =>
  useVisitReportLinks.setState((s) => ({ byAppt: { ...s.byAppt, [code]: (s.byAppt[code] ?? []).filter((id) => id !== documentId) } }))
export const forgetLocalLinks = (code: string) =>
  useVisitReportLinks.setState((s) => ({ byAppt: Object.fromEntries(Object.entries(s.byAppt).filter(([k]) => k !== code)) }))
