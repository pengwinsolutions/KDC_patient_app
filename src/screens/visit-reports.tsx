import { Btn, Div, P, Span } from '../components/primitives/index'
import React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Check, ChevronRight, Eye, FileText, FolderOpen, Image as ImageIcon, Plus, Trash2, Upload } from '../components/primitives/icons'
import { Button, IconButton } from '../components/ui/Button'
import { Card, FilterChip, ProgressBar } from '../components/ui/Display'
import { SheetModal, Skeleton } from '../components/ui/Feedback'
import { Field, Input } from '../components/ui/Inputs'
import { openDocument } from '../flows/files'
import { services } from '../services'
import type { PickedFile, PickResult } from '../services/documents'
import { errorMessage } from '../services/errors'
import { atToDay } from '../services/live/map'
import {
  loadDocuments,
  loadVisitDocuments,
  shareRecordWithVisit,
  shareUploadWithVisit,
  unshareFromVisit,
  type DocumentRow,
  type VisitContext,
  type VisitDocument,
  type VisitDocuments,
} from '../services/live/records'
import { showToast } from '../store/toast'
import { addPendingReport, clearPendingReports, removePendingReport, usePendingReports, type PendingReport } from '../store/visitReports'

const KINDS: { id: DocumentRow['kind']; label: string }[] = [
  { id: 'report', label: 'Test report' },
  { id: 'prescription', label: 'Old prescription' },
  { id: 'other', label: 'Medical bill or other' },
]
const kindLabel = (k: DocumentRow['kind']) => KINDS.find((x) => x.id === k)?.label ?? 'Other'
const MAX_REPORTS = 10

const today = () => new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

/** What the patient chose to add: a new photo or scan, or a document already in the records. */
export type ReportChoice = { file: PickedFile; title: string; kind: DocumentRow['kind'] } | { documentId: number; title: string; kind: DocumentRow['kind'] }

/* ============================================================ add-report flow */

type Step = { kind: 'source' } | { kind: 'records' } | { kind: 'name'; file: PickedFile }

/**
 * Where from (camera, gallery, health records) → name it → hand it to `onChoose`. The caller
 * uploads it (appointment) or queues it (booking); `onChoose` gets a progress callback for uploads.
 */
function AddReportFlow({
  open,
  onClose,
  memberId,
  excludeIds,
  note,
  action,
  onChoose,
}: {
  open: boolean
  onClose: () => void
  memberId?: string
  /** Records documents already added (shown as added). */
  excludeIds: number[]
  note: string
  /** The name step's button: "Share with doctor" or "Add". */
  action: string
  onChoose: (choice: ReportChoice, onProgress: (pct: number) => void) => Promise<void>
}) {
  const [step, setStep] = React.useState<Step>({ kind: 'source' })
  React.useEffect(() => {
    if (open) setStep({ kind: 'source' })
  }, [open])
  const [picking, setPicking] = React.useState(false)
  if (!open && !picking) return null

  const pick = async (from: () => Promise<PickResult>) => {
    // The camera and gallery open over the app: close the sheet first.
    setPicking(true)
    onClose()
    try {
      const result = await from()
      if (result.status === 'denied') return showToast('Allow camera and photo access in Settings', 'caution')
      if (result.status === 'error') return showToast(result.message, 'critical')
      if (result.status === 'picked') setStep({ kind: 'name', file: result.file })
      else setPicking(false)
    } catch {
      setPicking(false)
    }
  }
  const done = () => {
    setPicking(false)
    setStep({ kind: 'source' })
    onClose()
  }

  if (step.kind === 'name') return <NameSheet file={step.file} action={action} onClose={done} onChoose={onChoose} />
  if (step.kind === 'records') return <RecordsSheet memberId={memberId} excludeIds={excludeIds} onClose={done} onChoose={onChoose} />
  return (
    <SheetModal visible={open} onClose={onClose} title="Add a report" subtitle={note}>
      <Div className="gap-2.5 px-5 pb-5 pt-2">
        <SourceRow Icon={Camera} title="Take a photo" body="Lay the page flat in good light" onPress={() => void pick(services.documents.pickFromCamera)} />
        <SourceRow Icon={ImageIcon} title="Choose from gallery" body="A photo or screenshot of the report" onPress={() => void pick(services.documents.pickFromGallery)} />
        <SourceRow Icon={FolderOpen} title="From your health records" body="Something you uploaded before" onPress={() => setStep({ kind: 'records' })} />
      </Div>
    </SheetModal>
  )
}

function SourceRow({ Icon, title, body, onPress }: { Icon: typeof Camera; title: string; body: string; onPress: () => void }) {
  return (
    <Btn onPress={onPress} className="tap flex-row w-full items-center gap-3.5 rounded-card bg-white p-3.5 text-left ring-1 ring-inset ring-ink-100">
      <Span className="flex-col h-[40px] w-[40px] shrink-0 items-center justify-center rounded-tile bg-brand-50">
        <Icon className="h-[18px] w-[18px] text-brand-600" strokeWidth={2} />
      </Span>
      <Div className="min-w-0 flex-1">
        <P className="text-title-sm text-ink-900">{title}</P>
        <P className="text-caption text-ink-500">{body}</P>
      </Div>
      <ChevronRight className="h-[18px] w-[18px] shrink-0 text-ink-300" />
    </Btn>
  )
}

function NameSheet({ file, action, onClose, onChoose }: { file: PickedFile; action: string; onClose: () => void; onChoose: (c: ReportChoice, p: (pct: number) => void) => Promise<void> }) {
  const [title, setTitle] = React.useState(`Report, ${today()}`)
  const [kind, setKind] = React.useState<DocumentRow['kind']>('report')
  const [progress, setProgress] = React.useState<number | null>(null)
  const name = title.trim()
  const valid = name.length >= 2 && name.length <= 120
  const busy = progress !== null

  const submit = async () => {
    if (!valid || busy) return
    setProgress(0)
    try {
      await onChoose({ file, title: name, kind }, setProgress)
      onClose()
    } catch (e) {
      showToast(errorMessage(e, 'We couldn’t upload this report. Please try again.'), 'critical')
      setProgress(null)
    }
  }

  return (
    <SheetModal
      visible
      onClose={busy ? undefined : onClose}
      title="Name this report"
      subtitle={`${file.name} · ${file.size}`}
      footer={
        <Div className="px-5 pb-4 pt-2">
          <Button onClick={() => void submit()} disabled={!valid} loading={busy} icon={<Upload className="h-[17px] w-[17px]" strokeWidth={2.2} />}>
            {action}
          </Button>
        </Div>
      }
    >
      <Div className="gap-4 px-5 pt-2">
        <Field label="What is it?" hint="e.g. CBC, Lipid profile, Chest X-ray" error={name.length && !valid ? 'Use 2 to 120 characters' : undefined}>
          <Input value={title} onChangeText={setTitle} maxLength={120} editable={!busy} returnKeyType="done" selectTextOnFocus />
        </Field>
        <Div className="flex-row flex-wrap gap-2">
          {KINDS.map((k) => (
            <FilterChip key={k.id} active={kind === k.id} onClick={() => !busy && setKind(k.id)}>
              {k.label}
            </FilterChip>
          ))}
        </Div>
        {busy && progress > 0 && (
          <Div>
            <P className="mb-1.5 text-caption text-ink-400">Uploading {Math.round(progress)}%</P>
            <ProgressBar pct={progress} />
          </Div>
        )}
        <P className="text-caption leading-[17px] text-ink-400">It’s also saved in your health records.</P>
      </Div>
    </SheetModal>
  )
}

function RecordsSheet({ memberId, excludeIds, onClose, onChoose }: { memberId?: string; excludeIds: number[]; onClose: () => void; onChoose: (c: ReportChoice, p: (pct: number) => void) => Promise<void> }) {
  // Documents filed for the member the appointment is for.
  const docs = useQuery({ queryKey: ['documents', memberId ?? ''], queryFn: () => loadDocuments(memberId) })
  const [busy, setBusy] = React.useState<number | null>(null)
  const rows = docs.data?.rows ?? []

  const choose = async (d: DocumentRow) => {
    setBusy(d.id)
    try {
      await onChoose({ documentId: d.id, title: d.title, kind: d.kind }, () => undefined)
      onClose()
    } catch (e) {
      showToast(errorMessage(e, 'We couldn’t add this report. Please try again.'), 'critical')
      setBusy(null)
    }
  }

  return (
    <SheetModal visible onClose={onClose} title="From your health records" subtitle="Tap a document to add it.">
      <Div className="max-h-[420px] gap-2 px-5 pb-5 pt-2">
        {docs.isPending ? (
          <Skeleton className="h-[60px] w-full" rounded={14} />
        ) : docs.isError ? (
          <P className="py-4 text-center text-body-sm text-ink-500">We couldn’t load your documents. Please try again.</P>
        ) : !rows.length ? (
          <P className="py-4 text-center text-body-sm text-ink-500">No documents in your records yet. Take a photo or choose one from the gallery instead.</P>
        ) : (
          rows.map((d) => {
            const already = excludeIds.includes(d.id)
            return (
              <Btn
                key={d.id}
                disabled={already || busy !== null}
                onPress={() => void choose(d)}
                className={`tap flex-row w-full items-center gap-3 rounded-tile p-3 text-left ring-1 ring-inset ring-ink-100 ${already ? 'opacity-60' : ''}`}
              >
                <Span className="flex-col h-[36px] w-[36px] shrink-0 items-center justify-center rounded-[11px] bg-ink-50">
                  <FileText className="h-[16px] w-[16px] text-ink-500" strokeWidth={2.1} />
                </Span>
                <Div className="min-w-0 flex-1">
                  <P className="truncate text-body font-semibold text-ink-900">{d.title}</P>
                  <P className="truncate text-caption text-ink-400">
                    {kindLabel(d.kind)} · {atToDay(d.createdAt)}
                  </P>
                </Div>
                {already ? (
                  <Span className="flex-row items-center gap-1 text-caption font-semibold text-vital-700">
                    <Check className="h-[12px] w-[12px]" strokeWidth={2.6} /> Added
                  </Span>
                ) : busy === d.id ? (
                  <Span className="text-caption text-ink-400">Adding…</Span>
                ) : (
                  <ChevronRight className="h-[18px] w-[18px] shrink-0 text-ink-300" />
                )}
              </Btn>
            )
          })
        )}
      </Div>
    </SheetModal>
  )
}

/* ============================================================ appointment */

const visitKey = (code: string) => ['visit-documents', code]

/** Sends a choice to the appointment (upload, or link from the records). */
async function sendToVisit(ctx: VisitContext, choice: ReportChoice, onProgress?: (pct: number) => void): Promise<VisitDocuments> {
  return 'file' in choice ? shareUploadWithVisit(ctx, choice.file, { title: choice.title, kind: choice.kind }, onProgress) : shareRecordWithVisit(ctx, choice.documentId)
}

/**
 * Appointment → "Reports for your doctor". The patient shares recent test results, scans or an
 * old prescription for this visit so the doctor can review them before and during it. Add by
 * photo, from the gallery or from Health records; each upload is also kept in the records.
 * Reports can be removed until the consultation ends; with a server that links them to the
 * appointment, the patient also sees when the doctor opened each one.
 */
export function VisitReportsCard({ ctx, doctorName }: { ctx: VisitContext; doctorName: string }) {
  const client = useQueryClient()
  const key = visitKey(ctx.code)
  const visit = useQuery({ queryKey: [...key, ctx.editable, ctx.memberId], queryFn: () => loadVisitDocuments(ctx) })
  const [adding, setAdding] = React.useState(false)
  const [removing, setRemoving] = React.useState<VisitDocument | null>(null)

  const settle = (next: VisitDocuments) => {
    client.setQueryData([...key, ctx.editable, ctx.memberId], next)
    // The records screen counts and lists documents too.
    void client.invalidateQueries({ queryKey: ['documents'] })
    void client.invalidateQueries({ queryKey: ['record-counts'] })
  }

  if (visit.isPending) return <Skeleton className="h-[120px] w-full" rounded={16} />
  const data = visit.data
  // Nothing to show on a closed visit that never had reports (or if they can't load: the rest of the screen still works).
  if (!data || (!data.canEdit && !data.documents.length)) return null
  const full = data.documents.length >= data.max
  const linked = data.mode === 'linked'

  return (
    <Card elevation="tile">
      <Div className="flex-row items-start gap-3">
        <Span className="flex-col h-[38px] w-[38px] shrink-0 items-center justify-center rounded-tile bg-brand-50">
          <Upload className="h-[17px] w-[17px] text-brand-600" strokeWidth={2.2} />
        </Span>
        <Div className="min-w-0 flex-1">
          <Div className="flex-row items-center justify-between gap-2">
            <P className="text-title-sm text-ink-900">Reports for your doctor</P>
            {data.documents.length ? (
              <Span className="text-caption tabular-nums text-ink-400">
                {data.documents.length}/{data.max}
              </Span>
            ) : null}
          </Div>
          <P className="mt-0.5 text-body-sm leading-[19px] text-ink-500">
            {data.canEdit
              ? `Share recent test results, scans or old prescriptions so ${doctorName} can review them before your consultation.`
              : 'Shared for this consultation.'}
          </P>
        </Div>
      </Div>

      {data.documents.length ? (
        <Div className="mt-3 gap-2">
          {data.documents.map((d) => (
            <Div key={d.id} className="flex-row items-center gap-3 rounded-tile bg-ink-50/70 px-3 py-2.5">
              <Btn onPress={() => void openDocument(d.id)} className="tap flex-row min-w-0 flex-1 items-center gap-3 text-left" accessibilityLabel={`Open ${d.title}`}>
                <Span className="flex-col h-[36px] w-[36px] shrink-0 items-center justify-center rounded-[11px] bg-white">
                  <FileText className="h-[16px] w-[16px] text-brand-600" strokeWidth={2.1} />
                </Span>
                <Div className="min-w-0 flex-1">
                  <P className="truncate text-body font-semibold text-ink-900">{d.title}</P>
                  <Div className="mt-0.5 flex-row items-center gap-1">
                    {d.viewedAt ? (
                      <>
                        <Eye className="h-[11px] w-[11px] text-vital-600" strokeWidth={2.4} />
                        <Span className="text-caption font-semibold text-vital-700">Seen by the doctor</Span>
                      </>
                    ) : (
                      <Span className="text-caption text-ink-400">
                        {kindLabel(d.kind)} · added {atToDay(d.sharedAt)}
                        {linked ? ' · not opened yet' : ''}
                      </Span>
                    )}
                  </Div>
                </Div>
              </Btn>
              {data.canEdit && (
                <IconButton size={32} label={`Remove ${d.title}`} onClick={() => setRemoving(d)}>
                  <Trash2 className="h-[15px] w-[15px] text-ink-400" strokeWidth={2.2} />
                </IconButton>
              )}
            </Div>
          ))}
        </Div>
      ) : null}

      {data.canEdit && (
        <Button
          variant="tertiary"
          size="md"
          className="mt-3"
          disabled={full}
          onClick={() => setAdding(true)}
          icon={<Plus className="h-[16px] w-[16px]" strokeWidth={2.3} />}
        >
          {full ? `Up to ${data.max} reports` : data.documents.length ? 'Add another report' : 'Upload reports'}
        </Button>
      )}

      <AddReportFlow
        open={adding}
        onClose={() => setAdding(false)}
        memberId={ctx.memberId}
        excludeIds={data.documents.map((d) => d.id)}
        note={linked ? `Only ${doctorName} sees reports shared for this appointment.` : `${doctorName} can see them while your record is shared for this appointment.`}
        action="Share with doctor"
        onChoose={async (choice, onProgress) => {
          settle(await sendToVisit(ctx, choice, onProgress))
          showToast('Report shared with your doctor', 'success', choice.title)
        }}
      />

      {removing && <RemoveSheet ctx={ctx} doc={removing} linked={linked} onClose={() => setRemoving(null)} onRemoved={settle} />}
    </Card>
  )
}

function RemoveSheet({ ctx, doc, linked, onClose, onRemoved }: { ctx: VisitContext; doc: VisitDocument; linked: boolean; onClose: () => void; onRemoved: (v: VisitDocuments) => void }) {
  const [busy, setBusy] = React.useState(false)
  const remove = async () => {
    setBusy(true)
    try {
      onRemoved(await unshareFromVisit(ctx, doc.id))
      showToast('Report removed from this appointment', 'success', doc.title)
      onClose()
    } catch (e) {
      showToast(errorMessage(e, 'We couldn’t remove this report. Please try again.'), 'critical')
      setBusy(false)
    }
  }
  return (
    <SheetModal
      visible
      onClose={onClose}
      title="Remove from this appointment?"
      subtitle={
        linked
          ? `The doctor won’t see “${doc.title}” for this appointment any more. It stays in your health records.`
          : `“${doc.title}” stays in your health records. To delete it, go to Health records → Documents.`
      }
      footer={
        <Div className="gap-2 px-5 pb-4 pt-2">
          <Button variant="danger" onClick={() => void remove()} loading={busy}>
            Remove
          </Button>
          <Button variant="tertiary" onClick={onClose} disabled={busy}>
            Keep it
          </Button>
        </Div>
      }
    >
      <Div className="h-2" />
    </SheetModal>
  )
}

/* ============================================================ booking */

/**
 * Booking summary → "Reports for the doctor (optional)". Reports are queued here and uploaded
 * as soon as the booking is confirmed (see PostBookingReports), so nothing is uploaded for a
 * booking that's abandoned or fails to pay.
 */
export function PendingReportsCard({ bookingFor, memberId, doctorName }: { bookingFor: string; memberId?: string; doctorName: string }) {
  const state = usePendingReports()
  const items = state.for === bookingFor ? state.items : []
  const [adding, setAdding] = React.useState(false)
  const full = items.length >= MAX_REPORTS

  return (
    <Card elevation="tile">
      <Div className="flex-row items-start gap-3">
        <Span className="flex-col h-[38px] w-[38px] shrink-0 items-center justify-center rounded-tile bg-brand-50">
          <Upload className="h-[17px] w-[17px] text-brand-600" strokeWidth={2.2} />
        </Span>
        <Div className="min-w-0 flex-1">
          <P className="text-title-sm text-ink-900">
            Reports, prescriptions or bills <Span className="text-body-sm font-normal text-ink-400">(optional)</Span>
          </P>
          <P className="mt-0.5 text-body-sm leading-[19px] text-ink-500">
            Add recent test results, scans, old prescriptions or medical bills. They’re shared with {doctorName} once your booking is confirmed.
          </P>
        </Div>
      </Div>

      {items.length ? (
        <Div className="mt-3 gap-2">
          {items.map((r) => (
            <PendingRow key={r.key} r={r} />
          ))}
        </Div>
      ) : null}

      <Button
        variant="tertiary"
        size="md"
        className="mt-3"
        disabled={full}
        onClick={() => setAdding(true)}
        icon={<Plus className="h-[16px] w-[16px]" strokeWidth={2.3} />}
      >
        {full ? `Up to ${MAX_REPORTS} reports` : items.length ? 'Add another report' : 'Add reports'}
      </Button>

      <AddReportFlow
        open={adding}
        onClose={() => setAdding(false)}
        memberId={memberId}
        excludeIds={items.flatMap((r) => (r.documentId ? [r.documentId] : []))}
        note="Uploaded and shared with the doctor once your booking is confirmed."
        action="Add to booking"
        onChoose={async (choice) => {
          addPendingReport(bookingFor, 'file' in choice ? { file: choice.file, title: choice.title, kind: choice.kind } : { documentId: choice.documentId, title: choice.title, kind: choice.kind })
        }}
      />
    </Card>
  )
}

function PendingRow({ r }: { r: PendingReport }) {
  return (
    <Div className="flex-row items-center gap-3 rounded-tile bg-ink-50/70 px-3 py-2.5">
      <Span className="flex-col h-[36px] w-[36px] shrink-0 items-center justify-center rounded-[11px] bg-white">
        {r.file ? <ImageIcon className="h-[16px] w-[16px] text-brand-600" strokeWidth={2.1} /> : <FileText className="h-[16px] w-[16px] text-brand-600" strokeWidth={2.1} />}
      </Span>
      <Div className="min-w-0 flex-1">
        <P className="truncate text-body font-semibold text-ink-900">{r.title}</P>
        <P className="truncate text-caption text-ink-400">
          {kindLabel(r.kind)} · {r.file ? `${r.file.size} · uploads after booking` : 'from your records'}
        </P>
      </Div>
      <IconButton size={32} label={`Remove ${r.title}`} onClick={() => removePendingReport(r.key)}>
        <Trash2 className="h-[15px] w-[15px] text-ink-400" strokeWidth={2.2} />
      </IconButton>
    </Div>
  )
}

/**
 * Booking confirmed: uploads what was queued on the summary to the new appointment (showing
 * progress), then shows the appointment's reports so more can be added.
 */
export function PostBookingReports({ ctx, bookingFor, doctorName }: { ctx: VisitContext; bookingFor: string; doctorName: string }) {
  const client = useQueryClient()
  const [status, setStatus] = React.useState<{ done: number; total: number; failed: string[] } | null>(null)
  const started = React.useRef(false)

  React.useEffect(() => {
    if (started.current || !ctx.code) return
    const { for: f, items } = usePendingReports.getState()
    if (f !== bookingFor || !items.length) return
    started.current = true
    clearPendingReports()
    void (async () => {
      const failed: string[] = []
      setStatus({ done: 0, total: items.length, failed })
      for (const [i, r] of items.entries()) {
        try {
          if (r.file) await shareUploadWithVisit(ctx, r.file, { title: r.title, kind: r.kind })
          else if (r.documentId) await shareRecordWithVisit(ctx, r.documentId)
        } catch {
          failed.push(r.title)
        }
        setStatus({ done: i + 1, total: items.length, failed: [...failed] })
      }
      void client.invalidateQueries({ queryKey: visitKey(ctx.code) })
      void client.invalidateQueries({ queryKey: ['documents'] })
      if (failed.length) showToast(`${failed.length} report${failed.length === 1 ? '' : 's'} couldn’t be uploaded`, 'critical', 'Add them again below.')
      else showToast(`Report${items.length === 1 ? '' : 's'} shared with your doctor`, 'success')
    })()
  }, [ctx, bookingFor, client])

  if (status && status.done < status.total) {
    return (
      <Card elevation="tile">
        <P className="text-title-sm text-ink-900">Sharing your reports…</P>
        <P className="mb-2 mt-0.5 text-body-sm text-ink-500">
          {status.done} of {status.total} uploaded. Keep the app open for a moment.
        </P>
        <ProgressBar pct={(status.done / status.total) * 100} />
      </Card>
    )
  }
  return <VisitReportsCard ctx={ctx} doctorName={doctorName} />
}
