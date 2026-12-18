/**
 * No internet: the full-screen offline state drawn over the app, a slim banner instead on call
 * screens (covering a consultation would leave the patient unable to see or end it), and the
 * host that watches the network and catches data up on reconnect.
 */
import React from 'react'
import { View } from 'react-native'
import { onlineManager } from '@tanstack/react-query'
import { create } from 'zustand'
import { Div, P, Span } from '../primitives/index'
import { CloudOff, WifiOff } from '../primitives/icons'
import { Button } from './Button'
import { Loader } from './Loader'
import { DEVICE } from './Screen'
import { colors } from '../primitives/tokens'
import { LIVE } from '../../services/config'
import { syncAll } from '../../services/live/sync'
import { onReconnect, recheckConnectivity, startConnectivity, useConnectivity } from '../../store/connectivity'
import { useSession } from '../../store/session'
import { showToast } from '../../store/toast'

export const OFFLINE_TITLE = 'You’re offline'
export const OFFLINE_BODY = 'Check your Wi‑Fi or mobile data. We’ll reconnect automatically.'

/** Screens where a call may be running: offline shows a banner there, never a cover. */
const CALL_SCREENS = new Set(['waiting-room', 'video-call', 'audio-call'])

/** The screen on top, kept by the navigator (the offline cover sits outside it). */
export const useCurrentScreen = create<{ name: string | null }>(() => ({ name: null }))

/** The offline glyph: a Wi‑Fi-off mark in soft brand rings, with a cloud badge. */
export function OfflineIllustration() {
  return (
    <Div className="relative flex-col h-[132px] w-[132px] items-center justify-center">
      <Span className="absolute inset-0 rounded-full bg-brand-50" />
      <Span className="absolute inset-[16px] animate-pulseRing rounded-full bg-brand-100" />
      <Span className="relative flex-col h-[72px] w-[72px] items-center justify-center rounded-[24px] bg-white shadow-card">
        <WifiOff className="h-[32px] w-[32px] text-brand-600" strokeWidth={1.9} />
      </Span>
      <Span className="absolute bottom-[14px] right-[14px] flex-col h-[34px] w-[34px] items-center justify-center rounded-full bg-white shadow-tile">
        <CloudOff className="h-[17px] w-[17px] text-ink-400" strokeWidth={2.2} />
      </Span>
    </Div>
  )
}

/** The offline message with its "Try again" check. */
export function OfflineState({ title = OFFLINE_TITLE, body = OFFLINE_BODY, onRetry }: { title?: string; body?: string; onRetry?: () => void }) {
  const checking = useConnectivity((s) => s.checking)
  return (
    <Div className="flex-col items-center px-8 text-center">
      <OfflineIllustration />
      <P className="mt-7 text-title-md text-ink-900">{title}</P>
      <P className="mt-2 max-w-[290px] text-center text-body leading-[22px] text-ink-500">{body}</P>
      <Div className="mt-8 w-full">
        <Button loading={checking} onClick={onRetry ?? (() => void recheckConnectivity())} accessibilityLabel="Try again">
          Try again
        </Button>
      </Div>
      <Div className="mt-5 h-[20px] flex-row items-center justify-center gap-2">
        {checking ? (
          <P className="text-caption text-ink-400">Checking your connection…</P>
        ) : (
          <>
            <Span className="h-[6px] w-[6px] animate-pulse rounded-full bg-brand-600" />
            <P className="text-caption text-ink-400">Waiting for a connection</P>
          </>
        )}
      </Div>
    </Div>
  )
}

/** Call screens: a slim strip that leaves the call usable. */
function OfflineBanner() {
  return (
    <View
      pointerEvents="none"
      accessibilityRole="alert"
      style={{ position: 'absolute', left: 16, right: 16, top: DEVICE.safeTop + 8, zIndex: 90 }}
    >
      <Div className="flex-row items-center gap-2.5 rounded-full bg-ink-900/90 px-4 py-2.5 shadow-lift">
        <WifiOff className="h-[15px] w-[15px] text-white" strokeWidth={2.4} />
        <P className="flex-1 text-body-sm font-semibold text-white">{OFFLINE_TITLE} · reconnecting</P>
        <Loader size="sm" color={colors['brand-100']} />
      </Div>
    </View>
  )
}

/** Drawn over everything while the phone is offline; gone as soon as it's back. */
export function OfflineOverlay() {
  const offline = useConnectivity((s) => s.known && !s.online)
  const screen = useCurrentScreen((s) => s.name)
  if (!offline) return null
  if (screen && CALL_SCREENS.has(screen)) return <OfflineBanner />
  return (
    <View
      testID="offline-overlay"
      accessibilityViewIsModal
      style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 80, backgroundColor: 'white', justifyContent: 'center', paddingTop: DEVICE.safeTop, paddingBottom: DEVICE.safeBottom }}
    >
      <OfflineState />
    </View>
  )
}

/** Live, signed in: reloads the patient's data once the phone is back online. */
function catchUp() {
  if (!LIVE) return
  const { token, profileComplete } = useSession.getState()
  if (!token || !profileComplete) return
  void syncAll().catch(() => undefined)
}

/**
 * Starts the network watcher, tells React Query when the phone is offline (queries wait instead
 * of failing, and refetch on reconnect) and, on reconnect, says so and syncs.
 */
export function ConnectivityHost() {
  React.useEffect(() => {
    const stop = startConnectivity()
    onlineManager.setEventListener((setOnline) =>
      useConnectivity.subscribe((s, prev) => {
        if (s.online !== prev.online) setOnline(s.online)
      }),
    )
    const off = onReconnect(() => {
      showToast('Back online', 'success')
      catchUp()
    })
    return () => {
      off()
      stop()
    }
  }, [])
  return <OfflineOverlay />
}
