/**
 * Notifications: every kind opens the right screen (from the inbox or a push), and the inbox only
 * reloads when the server's unread count says something changed.
 */
import { notificationRoute, toNotification } from '../../src/services/live/notifications'
import { pushRoute } from '../../src/notifications/push'
import type { NotificationItem } from '../../src/types'

const item = (type: string, code: string | null = 'KDC-X-1') => ({ target: { type, code } }) as NotificationItem

describe('where a notification opens', () => {
  it.each([
    ['appointment', 'appointment-detail', { id: 'KDC-X-1' }],
    ['consultation', 'appointment-detail', { id: 'KDC-X-1' }],
    ['waiting_room', 'waiting-room', { id: 'KDC-X-1' }],
    ['prescription', 'prescription', { rxId: 'KDC-X-1' }],
    ['lab_report', 'lab-report', { id: 'KDC-X-1' }],
    ['lab_booking', 'diagnostic-tracking', { id: 'KDC-X-1' }],
    ['order', 'order-tracking', { id: 'KDC-X-1' }],
    ['payment', 'payments', {}],
    ['membership', 'membership-manage', {}],
    ['support_ticket', 'support-ticket', { id: 'KDC-X-1' }],
  ])('%s → %s', (type, screen, params) => {
    expect(notificationRoute(item(type))).toEqual({ screen, params })
  })

  it('a medicine return opens its order, also from older notices that carry the return’s code', () => {
    const data = { type: 'order', code: 'KDC-RT-1', order: 'KDC-PH-1' }
    const row = { id: 1, event: 'order.return_updated', category: 'Pharmacy', title: 't', body: 'b', data, unread: true, createdAt: '2026-12-01T05:00:00Z', group: 'Today' as const }
    expect(toNotification(row).target).toEqual({ type: 'order', code: 'KDC-PH-1' })
    expect(toNotification({ ...row, data: { type: 'order', code: 'KDC-PH-1' } }).target?.code).toBe('KDC-PH-1')
    expect(pushRoute({ data: { ...data, event: 'order.return_updated' } })).toEqual({ screen: 'order-tracking', params: { id: 'KDC-PH-1' } })
  })

  it('opens nothing for an unknown kind or without a code', () => {
    expect(notificationRoute(item('campaign'))).toBeNull()
    expect(notificationRoute(item('order', null))).toBeNull()
  })

  it('a support reply without a ticket code opens the ticket list', () => {
    expect(notificationRoute(item('support_ticket', null))).toEqual({ screen: 'support-tickets', params: {} })
    expect(pushRoute({ data: { type: 'support_ticket', code: 'TK-7' } })).toEqual({ screen: 'support-ticket', params: { id: 'TK-7' } })
  })

  it('a tapped push routes like the inbox, from its data', () => {
    expect(pushRoute({ data: { type: 'waiting_room', code: 'KDC-AP-9', event: 'consultation.doctor_ready' } })).toEqual({ screen: 'waiting-room', params: { id: 'KDC-AP-9' } })
    expect(pushRoute({ data: {} })).toBeNull()
    expect(pushRoute(null)).toBeNull()
  })
})

describe('keeping the inbox current', () => {
  beforeEach(() => jest.resetModules())

  it('reloads only when the server’s unread count differs from the app’s', async () => {
    jest.doMock('../../src/services/config', () => ({ LIVE: true, API_CONFIG: { useMock: false, baseUrl: 'http://test', timeoutMs: 1000 } }))
    const get = jest.fn()
    const sync = jest.fn(async () => undefined)
    jest.doMock('../../src/services/live/http', () => ({ api: { get } }))
    jest.doMock('../../src/services/live/sync', () => ({ syncOne: sync }))
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { checkInbox } = require('../../src/notifications/inbox') as typeof import('../../src/notifications/inbox')
    const { useNotifications } = require('../../src/store/notifications') as typeof import('../../src/store/notifications')
    useNotifications.getState().setAll([{ id: '1', group: 'Today', category: 'Appointments', title: 'a', body: 'b', time: 'now', unread: true }])

    get.mockResolvedValueOnce({ unread: 1 })
    await checkInbox()
    expect(sync).not.toHaveBeenCalled()

    get.mockResolvedValueOnce({ unread: 2 })
    await checkInbox()
    expect(sync).toHaveBeenCalledWith('notifications')

    get.mockRejectedValueOnce(new Error('offline'))
    await expect(checkInbox()).resolves.toBeUndefined()
  })
})
