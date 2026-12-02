import { Btn, Div, P, Span } from '../components/primitives/index'
import React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, FileText, LifeBuoy } from '../components/primitives/icons'
import { Screen } from '../components/ui/Screen'
import { ScreenHeader } from '../components/ui/Nav'
import { Button, StickyBar } from '../components/ui/Button'
import { TextArea } from '../components/ui/Inputs'
import { Card, Group, ListRow, Segmented, StatusBadge } from '../components/ui/Display'
import { Skeleton, StateBlock } from '../components/ui/Feedback'
import { useNav } from '../navigation/navigation'
import { showToast } from '../store/toast'
import { errorMessage } from '../services/errors'
import { atToDay, atToTime } from '../services/live/map'
import { canReply, loadTicket, loadTickets, replyToTicket, resolveTicket, type TicketRow, type TicketView } from '../services/live/support'
import { filePaths, openFileOrToast } from '../flows/files'

/** Badge tone by the server's ticket status. */
export const ticketTone = (status: string) =>
  status === 'resolved' || status === 'closed' ? ('neutral' as const) : status === 'waiting' ? ('caution' as const) : ('brand' as const)

const when = (at: string) => `${atToDay(at)}, ${atToTime(at)}`

/* ================================================== My tickets (live) ===== */

export function SupportTicketsScreen() {
  const nav = useNav()
  const [segment, setSegment] = React.useState<'open' | 'resolved'>('open')
  const query = useQuery({ queryKey: ['support-tickets', segment], queryFn: () => loadTickets(segment) })
  const rows: TicketRow[] = query.data?.rows ?? []
  return (
    <Screen background="bg-canvas" padBottom={false} onRefresh={() => query.refetch()}>
      <ScreenHeader title="My tickets" />
      <Div className="flex-1 px-5 pb-[40px] pt-4">
        <Segmented
          options={[
            { id: 'open', label: 'Open' },
            { id: 'resolved', label: 'Resolved' },
          ]}
          value={segment}
          onChange={(id) => setSegment(id as 'open' | 'resolved')}
        />
        <Div className="mt-4">
          {query.isPending && <Skeleton className="h-[140px] w-full" rounded={20} />}
          {query.isError && <StateBlock compact icon={<LifeBuoy className="h-[26px] w-[26px]" strokeWidth={1.9} />} title="Couldn’t load your tickets" body={errorMessage(query.error, 'Please try again.')} />}
          {query.isSuccess && rows.length === 0 && (
            <StateBlock
              compact
              icon={<LifeBuoy className="h-[26px] w-[26px]" strokeWidth={1.9} />}
              title={segment === 'open' ? 'No open tickets' : 'No resolved tickets'}
              body="Messages you send to KDC+ support appear here, with our replies."
            />
          )}
          {rows.length > 0 && (
            <Group>
              {rows.map((t, i) => (
                <ListRow
                  key={t.id}
                  onClick={() => nav.navigate('support-ticket', { params: { id: t.id } })}
                  title={t.subject}
                  subtitle={`${t.id} · ${t.category} · ${atToDay(t.updated)}`}
                  trailing={
                    <Span className="flex-row items-center gap-2">
                      <StatusBadge tone={ticketTone(t.status)}>{t.statusText}</StatusBadge>
                      <ChevronRight className="h-[17px] w-[17px] text-ink-300" />
                    </Span>
                  }
                  last={i === rows.length - 1}
                />
              ))}
            </Group>
          )}
        </Div>
      </Div>
    </Screen>
  )
}

/* =================================================== One ticket (live) ==== */

export function SupportTicketScreen() {
  const nav = useNav()
  const code: string = nav.params.id ?? ''
  const client = useQueryClient()
  const query = useQuery({ queryKey: ['support-ticket', code], queryFn: () => loadTicket(code), enabled: Boolean(code) })
  const [text, setText] = React.useState('')
  const [busy, setBusy] = React.useState<'reply' | 'resolve' | null>(null)
  const t = query.data

  const adopt = (view: TicketView) => {
    client.setQueryData(['support-ticket', code], view)
    void client.invalidateQueries({ queryKey: ['support-tickets'] })
  }
  const send = async () => {
    const body = text.trim()
    if (!body) return
    setBusy('reply')
    try {
      adopt(await replyToTicket(code, body))
      setText('')
    } catch (e) {
      showToast(errorMessage(e, 'Could not send your reply. Please try again.'), 'critical')
    } finally {
      setBusy(null)
    }
  }
  const resolve = async () => {
    setBusy('resolve')
    try {
      adopt(await resolveTicket(code))
      showToast('Marked as resolved')
    } catch (e) {
      showToast(errorMessage(e, 'Could not update the ticket. Please try again.'), 'critical')
    } finally {
      setBusy(null)
    }
  }

  const open = t ? t.status !== 'resolved' && t.status !== 'closed' : false
  return (
    <Screen background="bg-canvas" padBottom={false} onRefresh={() => query.refetch()}>
      <ScreenHeader title={t?.subject ?? 'Support ticket'} subtitle={code} />
      <Div className="flex-1 gap-3 px-5 pb-[220px] pt-4">
        {query.isPending && <Skeleton className="h-[160px] w-full" rounded={20} />}
        {query.isError && <StateBlock compact icon={<LifeBuoy className="h-[26px] w-[26px]" strokeWidth={1.9} />} title="Couldn’t load this ticket" body={errorMessage(query.error, 'Please try again.')} />}
        {t && (
          <>
            <Card elevation="tile">
              <Div className="flex-row items-center justify-between gap-3">
                <P className="min-w-0 flex-1 text-body-sm text-ink-500">
                  {t.category}
                  {t.bookingRef ? ` · ${t.bookingRef}` : ''}
                </P>
                <StatusBadge tone={ticketTone(t.status)}>{t.statusText}</StatusBadge>
              </Div>
              {open && (
                <Btn onPress={resolve} disabled={busy !== null} className="tap mt-3 self-start text-body-sm font-semibold text-brand-600">
                  {busy === 'resolve' ? 'Updating…' : 'My problem is solved'}
                </Btn>
              )}
            </Card>
            {t.thread.map((m) => {
              const mine = m.from === 'requester'
              return (
                <Div key={m.id} className={`max-w-[88%] rounded-card p-3.5 ${mine ? 'self-end bg-brand-600' : 'self-start bg-white shadow-tile'}`}>
                  <P className={`text-caption font-semibold ${mine ? 'text-white/70' : 'text-brand-600'}`}>{mine ? 'You' : m.name}</P>
                  <P className={`mt-1 text-body leading-[21px] ${mine ? 'text-white' : 'text-ink-900'}`}>{m.text}</P>
                  {m.attachments.map((fileId) => (
                    <Btn
                      key={fileId}
                      onPress={() => void openFileOrToast(filePaths.ticketAttachment(code, fileId), `attachment-${fileId}`)}
                      className="tap mt-2 flex-row items-center gap-1.5"
                    >
                      <FileText className={`h-[14px] w-[14px] ${mine ? 'text-white' : 'text-brand-600'}`} strokeWidth={2.2} />
                      <Span className={`text-caption font-semibold ${mine ? 'text-white' : 'text-brand-600'}`}>Open attachment</Span>
                    </Btn>
                  ))}
                  <P className={`mt-1.5 text-[10.5px] ${mine ? 'text-white/60' : 'text-ink-400'}`}>{when(m.at)}</P>
                </Div>
              )
            })}
          </>
        )}
      </Div>

      {t && (
        <StickyBar>
          {canReply(t.status) ? (
            <Div className="gap-2.5">
              <TextArea value={text} onChangeText={setText} placeholder={open ? 'Write a reply' : 'Reply to reopen this ticket'} maxLength={4000} className="!min-h-[64px]" />
              <Button loading={busy === 'reply'} disabled={!text.trim()} onClick={send}>
                Send reply
              </Button>
            </Div>
          ) : (
            <Div className="gap-2.5">
              <P className="text-center text-caption text-ink-400">This ticket is closed. Send a new message if you still need help.</P>
              <Button variant="tertiary" onClick={() => nav.navigate('help')}>
                New message
              </Button>
            </Div>
          )}
        </StickyBar>
      )}
    </Screen>
  )
}
