/** Support tickets on the backend (/me/support-tickets): "Chat support", "My tickets" and each thread. */
import { api, qs } from './http'

export interface TicketRow {
  id: string
  subject: string
  category: string
  priority: string
  status: string
  statusText: string
  created: string
  updated: string
}

export interface TicketMessage {
  id: number
  /** requester (the patient) or support ("KDC+ Support"). */
  from: 'requester' | 'support' | string
  name: string
  text: string
  attachments: number[]
  at: string
}

export interface TicketView extends TicketRow {
  bookingRef: string | null
  thread: TicketMessage[]
}

export const loadTicketCategories = () => api.get<string[]>('me/support-tickets/categories')
export const loadTickets = (status?: 'open' | 'resolved') => api.get<{ rows: TicketRow[]; total: number }>(`me/support-tickets${qs({ status, limit: 50 })}`)
export const createTicket = (t: { subject: string; category: string; description: string; bookingRef?: string }) => api.post<{ id: string }>('me/support-tickets', t)
export const loadTicket = (code: string) => api.get<TicketView>(`me/support-tickets/${encodeURIComponent(code)}`)
/** Replying reopens a resolved ticket; a closed one needs a new ticket (409). */
export const replyToTicket = (code: string, text: string) => api.post<TicketView>(`me/support-tickets/${encodeURIComponent(code)}/messages`, { text })
export const resolveTicket = (code: string) => api.post<TicketView>(`me/support-tickets/${encodeURIComponent(code)}/resolve`, {})

/** A closed ticket takes no replies; everything else does. */
export const canReply = (status: string) => status !== 'closed'
