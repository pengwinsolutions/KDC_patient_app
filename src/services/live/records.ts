/**
 * Health records on the backend: a member's timeline, the counts on the records screen,
 * and documents the patient uploads (POST /files, then POST /patient/documents).
 */
import type { TimelineEvent } from '../../types'
import type { PickedFile } from '../documents'
import { api, qs, upload } from './http'
import { ServiceError } from '../errors'
import { forgetLocalLinks, linkLocally, unlinkLocally, useVisitReportLinks } from '../../store/visitReports'
import { atToDay, atToTime } from './map'

interface TimelineRow {
  type: TimelineEvent['type']
  title: string
  meta: string
  at: string
  ref: string
}

export const TIMELINE_PAGE = 50

export function toEvent(r: TimelineRow): TimelineEvent {
  return { id: `${r.type}:${r.ref}`, type: r.type, title: r.title, meta: r.meta, date: atToDay(r.at), time: atToTime(r.at), ref: r.ref }
}

export async function loadTimeline(memberId: string, page = 1): Promise<{ events: TimelineEvent[]; total: number }> {
  const r = await api.get<{ rows: TimelineRow[]; total: number }>(`patient/members/${memberId}/timeline${qs({ page, limit: TIMELINE_PAGE })}`)
  return { events: r.rows.map(toEvent), total: r.total }
}

export interface RecordCounts {
  prescriptions: number
  reports: number
  consultations: number
  documents: number
}

const total = async (path: string) => (await api.get<{ total: number }>(path)).total

/** What the records screen's four tiles count, for one member. */
export async function loadRecordCounts(memberId: string): Promise<RecordCounts> {
  const [prescriptions, reports, consultations, documents] = await Promise.all([
    total(`patient/prescriptions${qs({ memberId, limit: 1 })}`),
    total(`patient/reports${qs({ memberId, limit: 1 })}`),
    total(`patient/appointments${qs({ scope: 'completed', memberId, limit: 1 })}`),
    total(`patient/documents${qs({ memberId, limit: 1 })}`),
  ])
  return { prescriptions, reports, consultations, documents }
}

export interface DocumentRow {
  id: number
  kind: 'prescription' | 'report' | 'other'
  title: string
  memberId: number | null
  memberName: string | null
  file: { id: number; name: string; mime: string; sizeBytes: number }
  createdAt: string
}

export const loadDocuments = (memberId?: string) => api.get<{ rows: DocumentRow[]; total: number }>(`patient/documents${qs({ memberId, limit: 50 })}`)

/** Uploads a picked file and files it in the patient's records. */
export async function addDocument(file: PickedFile, meta: { kind: DocumentRow['kind']; title: string; memberId?: string }, onProgress?: (pct: number) => void) {
  const f = await upload('patient_document', file, onProgress)
  return api.post<DocumentRow>('patient/documents', { fileId: f.id, kind: meta.kind, title: meta.title, memberId: meta.memberId ? Number(meta.memberId) : undefined })
}

export const deleteDocument = (id: number | string) => api.del(`patient/documents/${id}`)

// ------------------------------------------------------------- reports for one appointment

/** A report the patient shared with the doctor for one visit (the id is the document's in their records). */
export interface VisitDocument {
  id: number
  kind: DocumentRow['kind']
  title: string
  file: DocumentRow['file']
  sharedAt: string
  /** When the doctor first opened it; null until then (or when the server can't tell: `mode` records). */
  viewedAt: string | null
}

export interface VisitDocuments {
  documents: VisitDocument[]
  /** Reports can be added or removed until the consultation ends. */
  canEdit: boolean
  max: number
  /**
   * linked: the server ties each report to the appointment (only its doctor sees them there, with "seen").
   * records: an older server without that: reports go to the health records, which the booking already
   * shares with the doctor; the app remembers which ones were added for this appointment.
   */
  mode: 'linked' | 'records'
}

/** Where the reports are for: the appointment, the member it's for, and whether it's still open. */
export interface VisitContext {
  code: string
  memberId?: string
  editable: boolean
}

const MAX_REPORTS = 10
const visitPath = (code: string) => `patient/appointments/${encodeURIComponent(code)}/documents`

/** The server predates linked reports (its 404 is for the route, not for the appointment). */
const routeMissing = (e: unknown) => e instanceof ServiceError && e.code === 'not_found' && /route not found/i.test(e.message)

let linkedSupported: boolean | null = null

async function fromRecords(ctx: VisitContext): Promise<VisitDocuments> {
  const ids = useVisitReportLinks.getState().byAppt[ctx.code] ?? []
  const rows = ids.length ? (await loadDocuments(ctx.memberId)).rows : []
  const documents = ids
    .map((id) => rows.find((r) => r.id === id))
    .filter((r): r is DocumentRow => Boolean(r))
    .map((r) => ({ id: r.id, kind: r.kind, title: r.title, file: r.file, sharedAt: r.createdAt, viewedAt: null }))
  return { documents, canEdit: ctx.editable, max: MAX_REPORTS, mode: 'records' }
}

export async function loadVisitDocuments(ctx: VisitContext): Promise<VisitDocuments> {
  if (linkedSupported !== false) {
    try {
      let v = await api.get<Omit<VisitDocuments, 'mode'>>(visitPath(ctx.code))
      linkedSupported = true
      // Reports added while the server couldn't link them: link them now (once).
      const pending = useVisitReportLinks.getState().byAppt[ctx.code] ?? []
      if (pending.length && v.canEdit) {
        for (const documentId of pending) {
          if (v.documents.some((d) => d.id === documentId)) continue
          v = await api.post<Omit<VisitDocuments, 'mode'>>(visitPath(ctx.code), { documentId }).catch(() => v)
        }
      }
      if (pending.length) forgetLocalLinks(ctx.code)
      return { ...v, mode: 'linked' }
    } catch (e) {
      if (!routeMissing(e)) throw e
      linkedSupported = false
    }
  }
  return fromRecords(ctx)
}

/** Adds a photo or scan for the visit; it's also kept in the health records. */
export async function shareUploadWithVisit(ctx: VisitContext, file: PickedFile, meta: { title: string; kind: DocumentRow['kind'] }, onProgress?: (pct: number) => void): Promise<VisitDocuments> {
  if (linkedSupported === false) {
    const doc = await addDocument(file, { ...meta, memberId: ctx.memberId }, onProgress)
    linkLocally(ctx.code, doc.id)
    return fromRecords(ctx)
  }
  const f = await upload('patient_document', file, onProgress)
  try {
    return { ...(await api.post<Omit<VisitDocuments, 'mode'>>(visitPath(ctx.code), { fileId: f.id, title: meta.title, kind: meta.kind })), mode: 'linked' }
  } catch (e) {
    if (!routeMissing(e)) throw e
    linkedSupported = false
    const doc = await api.post<DocumentRow>('patient/documents', { fileId: f.id, kind: meta.kind, title: meta.title, memberId: ctx.memberId ? Number(ctx.memberId) : undefined })
    linkLocally(ctx.code, doc.id)
    return fromRecords(ctx)
  }
}

/** Adds a document already in the health records. */
export async function shareRecordWithVisit(ctx: VisitContext, documentId: number): Promise<VisitDocuments> {
  if (linkedSupported !== false) {
    try {
      return { ...(await api.post<Omit<VisitDocuments, 'mode'>>(visitPath(ctx.code), { documentId })), mode: 'linked' }
    } catch (e) {
      if (!routeMissing(e)) throw e
      linkedSupported = false
    }
  }
  linkLocally(ctx.code, documentId)
  return fromRecords(ctx)
}

/** Removes it from the appointment; it stays in the health records. */
export async function unshareFromVisit(ctx: VisitContext, documentId: number): Promise<VisitDocuments> {
  if (linkedSupported === false) {
    unlinkLocally(ctx.code, documentId)
    return fromRecords(ctx)
  }
  return { ...(await api.del<Omit<VisitDocuments, 'mode'>>(`${visitPath(ctx.code)}/${documentId}`)), mode: 'linked' }
}
