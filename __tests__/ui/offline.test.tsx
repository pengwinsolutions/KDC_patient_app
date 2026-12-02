/**
 * No internet: the offline cover follows NetInfo (after its grace period for a momentary drop),
 * a call screen gets a banner instead, "Try again" re-checks, and reconnecting says so.
 * The page loader is a progress bar for screen readers.
 */
import React from 'react'
import NetInfo from '@react-native-community/netinfo'
import ReactTestRenderer from 'react-test-renderer'
import { ConnectivityHost, useCurrentScreen } from '../../src/components/ui/Offline'
import { Loader } from '../../src/components/ui/Loader'
import { OFFLINE_GRACE_MS, resetConnectivity, useConnectivity } from '../../src/store/connectivity'
import { useToastStore } from '../../src/store/toast'
import { cleanup, press, render, textOf } from '../../test-utils/harness'

const netinfo = NetInfo as unknown as { addEventListener: jest.Mock; refresh: jest.Mock }
const OFFLINE = { isConnected: false, isInternetReachable: false }
const ONLINE = { isConnected: true, isInternetReachable: true }

/** The listener the app registered with NetInfo. */
const report = async (state: object) => {
  const listener = netinfo.addEventListener.mock.calls.at(-1)?.[0]
  await ReactTestRenderer.act(async () => listener(state))
}
const wait = (ms: number) => ReactTestRenderer.act(() => new Promise<void>((r) => setTimeout(r, ms)))
const overlay = (root: ReactTestRenderer.ReactTestInstance) => root.findAll((n) => n.props.testID === 'offline-overlay').length > 0

beforeEach(() => {
  resetConnectivity()
  useCurrentScreen.setState({ name: 'home' })
  useToastStore.setState({ current: null })
})
afterEach(cleanup)

describe('offline cover', () => {
  it('shows nothing until NetInfo has reported, and while online', async () => {
    const r = await render(<ConnectivityHost />)
    expect(overlay(r.root)).toBe(false)
    await report(ONLINE)
    expect(overlay(r.root)).toBe(false)
  })

  it('appears when NetInfo reports offline and hides once back online, with a toast', async () => {
    const r = await render(<ConnectivityHost />)
    await report(OFFLINE)
    // A momentary drop doesn't count yet.
    expect(overlay(r.root)).toBe(false)
    await wait(OFFLINE_GRACE_MS + 50)
    expect(overlay(r.root)).toBe(true)
    expect(textOf(r.root)).toContain('You’re offline')
    expect(textOf(r.root)).toContain('Check your Wi‑Fi or mobile data. We’ll reconnect automatically.')

    await report(ONLINE)
    expect(overlay(r.root)).toBe(false)
    expect(useToastStore.getState().current?.title).toBe('Back online')
  })

  it('counts a network without internet as offline', async () => {
    const r = await render(<ConnectivityHost />)
    await report({ isConnected: true, isInternetReachable: false })
    await wait(OFFLINE_GRACE_MS + 50)
    expect(overlay(r.root)).toBe(true)
    // Reachability not known yet: not offline.
    await report({ isConnected: true, isInternetReachable: null })
    expect(overlay(r.root)).toBe(false)
  })

  it('"Try again" re-checks with NetInfo.refresh and clears the cover when it finds a connection', async () => {
    const r = await render(<ConnectivityHost />)
    await report(OFFLINE)
    await wait(OFFLINE_GRACE_MS + 50)
    netinfo.refresh.mockResolvedValueOnce(ONLINE)
    await press(r.root, 'Try again')
    // The check is running: the button shows the loader.
    expect(useConnectivity.getState().checking).toBe(true)
    expect(r.root.findAll((n) => n.props.accessibilityRole === 'progressbar').length).toBeGreaterThan(0)
    await wait(700)
    expect(netinfo.refresh).toHaveBeenCalled()
    expect(useConnectivity.getState().checking).toBe(false)
    expect(overlay(r.root)).toBe(false)
  })

  it('shows a slim banner, not the cover, on a call screen', async () => {
    useCurrentScreen.setState({ name: 'video-call' })
    const r = await render(<ConnectivityHost />)
    await report(OFFLINE)
    await wait(OFFLINE_GRACE_MS + 50)
    expect(overlay(r.root)).toBe(false)
    expect(textOf(r.root)).toContain('You’re offline · reconnecting')
  })
})

describe('Loader', () => {
  it('renders as a progress bar labelled Loading, with an optional label', async () => {
    const r = await render(<Loader size="lg" />)
    const bar = r.root.findAll((n) => n.props.accessibilityRole === 'progressbar')[0]
    expect(bar.props.accessibilityLabel).toBe('Loading')
    const labelled = await render(<Loader size="lg" label="Finding open times…" />)
    expect(textOf(labelled.root)).toContain('Finding open times…')
  })
})
