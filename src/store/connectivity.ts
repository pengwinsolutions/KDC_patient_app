/**
 * Is the phone online? One NetInfo watcher for the whole app (started by <ConnectivityHost>).
 *
 * - Offline means no network (`isConnected === false`) or a network without internet
 *   (`isInternetReachable === false`, once NetInfo has checked). Until NetInfo's first report the
 *   app counts as online, so a launch never flashes the offline screen.
 * - A drop must last OFFLINE_GRACE_MS before it counts: switching between Wi‑Fi and mobile data
 *   reports a disconnect for a moment.
 * - Coming back online runs the `onReconnect` listeners (toast, data sync).
 */
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo'
import { create } from 'zustand'

export const OFFLINE_GRACE_MS = 1200
/** "Try again" shows its loader at least this long, so a quick answer doesn't just flicker. */
const MIN_CHECK_MS = 600

interface ConnectivityState {
  /** False until NetInfo has reported once. */
  known: boolean
  online: boolean
  /** A "Try again" check is running. */
  checking: boolean
}

export const useConnectivity = create<ConnectivityState>(() => ({ known: false, online: true, checking: false }))

/** True while the phone is online (or before the first check). */
export const useOnline = () => useConnectivity((s) => s.online)

export const isOfflineState = (s: Pick<NetInfoState, 'isConnected' | 'isInternetReachable'>) =>
  s.isConnected === false || s.isInternetReachable === false

const reconnectListeners = new Set<() => void>()

/** Runs `fn` each time the phone comes back online after being offline. Returns the unsubscribe. */
export function onReconnect(fn: () => void): () => void {
  reconnectListeners.add(fn)
  return () => {
    reconnectListeners.delete(fn)
  }
}

let pendingOffline: ReturnType<typeof setTimeout> | null = null
/** NetInfo's latest word, before the grace period: a request failing now is explained by it. */
let lastReportOffline = false

/** Is the phone offline right now (including a drop still inside its grace period)? */
export const deviceOffline = () => lastReportOffline || !useConnectivity.getState().online

function setOnline(online: boolean) {
  const was = useConnectivity.getState().online
  useConnectivity.setState({ online, known: true })
  if (online && !was) reconnectListeners.forEach((fn) => fn())
}

/** Applies one NetInfo report. `immediate`: an explicit re-check, no grace period. */
export function applyNetState(state: Pick<NetInfoState, 'isConnected' | 'isInternetReachable'>, immediate = false) {
  const offline = isOfflineState(state)
  lastReportOffline = offline
  if (!offline) {
    if (pendingOffline) clearTimeout(pendingOffline)
    pendingOffline = null
    setOnline(true)
    return
  }
  if (immediate || !useConnectivity.getState().online) {
    setOnline(false)
    return
  }
  if (pendingOffline) return
  pendingOffline = setTimeout(() => {
    pendingOffline = null
    setOnline(false)
  }, OFFLINE_GRACE_MS)
}

/** Starts watching the network; returns the stop function. */
export function startConnectivity(): () => void {
  const unsubscribe = NetInfo.addEventListener((s) => applyNetState(s))
  return () => {
    unsubscribe?.()
    if (pendingOffline) clearTimeout(pendingOffline)
    pendingOffline = null
  }
}

/** "Try again": asks NetInfo to check now. Resolves to whether the phone is online. */
export async function recheckConnectivity(): Promise<boolean> {
  useConnectivity.setState({ checking: true })
  try {
    const [state] = await Promise.all([NetInfo.refresh(), new Promise((r) => setTimeout(r, MIN_CHECK_MS))])
    applyNetState(state, true)
  } catch {
    // Keep the current state: the watcher reports the next change.
  } finally {
    useConnectivity.setState({ checking: false })
  }
  return useConnectivity.getState().online
}

/** Tests: back to the launch state. */
export function resetConnectivity() {
  lastReportOffline = false
  if (pendingOffline) clearTimeout(pendingOffline)
  pendingOffline = null
  useConnectivity.setState({ known: false, online: true, checking: false })
}
