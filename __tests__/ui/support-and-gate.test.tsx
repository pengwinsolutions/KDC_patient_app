/**
 * Live: "My tickets" lists the patient's tickets and opens a thread they can answer; the app gate
 * blocks a build below the server's minimum version and during maintenance; switched-off features
 * and cash on delivery aren't offered. The http layer is mocked: no backend is needed.
 */
import React from 'react'
import { Text } from 'react-native'

jest.doMock('../../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'http://127.0.0.1:9/api/v1', timeoutMs: 2000 },
  LIVE: true,
}))
jest.doMock('../../src/navigation/navigation', () => ({
  useNav: () => require('../../test-utils/harness').nav,
  devLaunch: { active: true },
  routes: { aliases: {}, tabRoots: new Set() },
  MAIN: 'main',
  resetAction: jest.fn(),
}))
jest.doMock('@react-navigation/native', () => ({ useNavigation: () => ({ setOptions: jest.fn(), addListener: () => () => undefined }), useIsFocused: () => true }))
const get = jest.fn()
const post = jest.fn()
const pub = jest.fn()
jest.doMock('../../src/services/live/http', () => {
  const actual = jest.requireActual('../../src/services/live/http')
  return { ...actual, api: { ...actual.api, get, post, pub } }
})

const { SupportTicketsScreen, SupportTicketScreen } = require('../../src/screens/support') as typeof import('../../src/screens/support')
const { AppGate } = require('../../src/components/ui/AppGate') as typeof import('../../src/components/ui/AppGate')
const { HomeScreen } = require('../../src/screens/home') as typeof import('../../src/screens/home')
const { useAppConfig, DEFAULT_APP_CONFIG } = require('../../src/store/appConfig') as typeof import('../../src/store/appConfig')
const { cleanup, nav, press, render, resetNav, textOf, type } = require('../../test-utils/harness') as typeof import('../../test-utils/harness')

const row = { id: 'TK-7', subject: 'Cannot see my report', category: 'Diagnostics', priority: 'Medium', status: 'waiting', statusText: 'Waiting for your reply', created: '2026-11-25T04:00:00.000Z', updated: '2026-11-25T05:00:00.000Z' }
const thread = [
  { id: 1, from: 'requester', name: 'Asha', text: 'My lab report is missing.', attachments: [], at: '2026-11-25T04:00:00.000Z' },
  { id: 2, from: 'support', name: 'KDC+ Support', text: 'Which booking is it?', attachments: [], at: '2026-11-25T05:00:00.000Z' },
]

afterEach(cleanup)
beforeEach(() => {
  resetNav()
  get.mockReset()
  post.mockReset()
  pub.mockReset()
  useAppConfig.setState({ ...DEFAULT_APP_CONFIG })
})

describe('My tickets', () => {
  it('lists open tickets and opens one', async () => {
    get.mockResolvedValue({ rows: [row], total: 1 })
    const r = await render(<SupportTicketsScreen />)
    expect(get).toHaveBeenCalledWith('me/support-tickets?status=open&limit=50')
    expect(textOf(r.root)).toContain('Cannot see my report')
    expect(textOf(r.root)).toContain('Waiting for your reply')
    await press(r.root, 'Cannot see my report')
    expect(nav.navigate).toHaveBeenCalledWith('support-ticket', { params: { id: 'TK-7' } })
  })

  it('shows the thread with support’s reply, and sends the patient’s answer', async () => {
    nav.params = { id: 'TK-7' }
    get.mockResolvedValue({ ...row, bookingRef: null, thread })
    const r = await render(<SupportTicketScreen />)
    expect(get).toHaveBeenCalledWith('me/support-tickets/TK-7')
    const text = textOf(r.root)
    expect(text).toContain('KDC+ Support')
    expect(text).toContain('Which booking is it?')
    post.mockResolvedValue({ ...row, status: 'in_progress', statusText: 'In progress', bookingRef: null, thread: [...thread, { id: 3, from: 'requester', name: 'Asha', text: 'KDC-DX-12', attachments: [], at: '2026-11-25T06:00:00.000Z' }] })
    await type(r.root, 'Write a reply', 'KDC-DX-12')
    await press(r.root, 'Send reply')
    expect(post).toHaveBeenCalledWith('me/support-tickets/TK-7/messages', { text: 'KDC-DX-12' })
    expect(textOf(r.root)).toContain('In progress')
  })

  it('a closed ticket takes no reply', async () => {
    nav.params = { id: 'TK-7' }
    get.mockResolvedValue({ ...row, status: 'closed', statusText: 'Closed', bookingRef: null, thread })
    const r = await render(<SupportTicketScreen />)
    expect(textOf(r.root)).toContain('This ticket is closed')
    expect(textOf(r.root)).not.toContain('Send reply')
  })
})

describe('the app gate', () => {
  const App = () => <Text>the app</Text>

  it('lets the app through by default and when the config can’t load', async () => {
    pub.mockRejectedValue(new Error('offline'))
    const r = await render(<AppGate><App /></AppGate>)
    expect(pub).toHaveBeenCalledWith('config/public?app=patient')
    expect(textOf(r.root)).toContain('the app')
  })

  it('asks for an update below the minimum version', async () => {
    pub.mockResolvedValue({ app: { minVersion: '99.0.0' } })
    const r = await render(<AppGate><App /></AppGate>)
    expect(textOf(r.root)).toContain('Please update KDC+')
    expect(textOf(r.root)).not.toContain('the app')
  })

  it('shows the maintenance notice, and lets the app back once it’s over', async () => {
    pub.mockResolvedValueOnce({ maintenance: { enabled: true, message: 'Back at 6 AM' } })
    const r = await render(<AppGate><App /></AppGate>)
    expect(textOf(r.root)).toContain('Back at 6 AM')
    pub.mockResolvedValueOnce({ maintenance: { enabled: false } })
    await press(r.root, 'Try again')
    expect(textOf(r.root)).toContain('the app')
  })
})

it('home hides what the admin switched off', async () => {
  useAppConfig.setState({ features: { pharmacy: false, 'consultations.audio': false, membership: false } })
  const r = await render(<HomeScreen />)
  const text = textOf(r.root)
  expect(text).not.toContain('Order medicines')
  expect(text).not.toContain('Upload Rx')
  expect(text).toContain('Book a lab test')
  expect(text).not.toContain('Voice call')
  expect(text).toContain('Video')
  expect(text).not.toContain('KDC+ Plus')
})

it('home offers to rejoin a consultation the doctor is still running', async () => {
  const { useAppointments } = require('../../src/store/appointments') as typeof import('../../src/store/appointments')
  const { appointments: sample } = require('../../src/mock-data/mock') as typeof import('../../src/mock-data/mock')
  const items = useAppointments.getState().items
  const first = { ...sample.find((a) => a.mode !== 'clinic')!, status: 'in-progress' as const, callLive: true }
  useAppointments.setState({ items: [first] })
  const r = await render(<HomeScreen />)
  expect(textOf(r.root)).toContain('Consultation in progress')
  await press(r.root, 'Rejoin')
  expect(nav.navigate).toHaveBeenCalledWith('waiting-room', { params: { id: first.id } })
  useAppointments.setState({ items })
  const after = await render(<HomeScreen />)
  expect(textOf(after.root)).not.toContain('Consultation in progress')
})
