/**
 * A stand-in for VideoSDK in Jest (the real SDK needs its native RTC module). Tests drive it:
 * `emitRoom('onRoomJoined')`, `updateVideoSDK(() => videosdk.participants.set(...))`, and check
 * the spies on `videosdk.room`. Reset between tests with `resetVideoSDK()`.
 */
import React from 'react'

type Callbacks = Record<string, ((...args: never[]) => void) | undefined>
interface FakeParticipant {
  id: string
  local: boolean
}

/* Like the real hooks, the stand-in's hooks re-render when the room changes. */
const subscribers = new Set<() => void>()
let version = 0
const useVersion = () =>
  React.useSyncExternalStore(
    (notify) => {
      subscribers.add(notify)
      return () => void subscribers.delete(notify)
    },
    () => version,
  )

/** Changes the room's participants/cameras/mute state and re-renders, as VideoSDK would. Wrap in act(). */
export function updateVideoSDK(change: () => void) {
  change()
  version++
  subscribers.forEach((notify) => notify())
}

function makeRoom() {
  return {
    leave: jest.fn(async () => undefined),
    muteMic: jest.fn(async () => updateVideoSDK(() => (videosdk.micOn = false))),
    unmuteMic: jest.fn(async () => updateVideoSDK(() => (videosdk.micOn = true))),
    enableCam: jest.fn(async () => updateVideoSDK(() => (videosdk.camOn = true))),
    disableCam: jest.fn(async () => updateVideoSDK(() => (videosdk.camOn = false))),
    changeCam: jest.fn(async (_deviceId?: string) => undefined),
    changeMic: jest.fn(async (_deviceId?: string) => undefined),
  }
}

export const videosdk = {
  room: makeRoom(),
  /** The latest callbacks the call screen gave useRoom. */
  callbacks: {} as Callbacks,
  /** RoomProvider's props (config, token, joinWithoutUserInteraction), once rendered. */
  providerProps: null as Record<string, unknown> | null,
  /** The local participant exists once joined. */
  local: null as FakeParticipant | null,
  participants: new Map<string, FakeParticipant>(),
  /** Participant ids whose camera is on. */
  cameras: new Set<string>(),
  micOn: true,
  camOn: true,
  mics: [
    { deviceId: 'SPEAKER_PHONE', label: 'SPEAKER_PHONE', kind: 'audioinput' },
    { deviceId: 'EARPIECE', label: 'EARPIECE', kind: 'audioinput' },
  ],
}

export function resetVideoSDK() {
  videosdk.room = makeRoom()
  videosdk.callbacks = {}
  videosdk.providerProps = null
  videosdk.local = null
  videosdk.participants = new Map()
  videosdk.cameras = new Set()
  videosdk.micOn = true
  videosdk.camOn = true
}

/** Fires one of the room's events (onRoomJoined, onRoomStateChanged, …). Wrap in act(). */
export function emitRoom(event: string, ...args: unknown[]) {
  ;(videosdk.callbacks[event] as ((...a: unknown[]) => void) | undefined)?.(...args)
}

/** Joins the local participant ('patient-7') and fires onRoomJoined. Wrap in act(). */
export function joinRoom() {
  updateVideoSDK(() => {
    videosdk.local = { id: 'patient-7', local: true }
    videosdk.participants.set('patient-7', videosdk.local)
  })
  emitRoom('onRoomJoined', { messages: [], switchRoomId: null })
}

class FakeMediaStream {
  constructor(private tracks: { id: string }[]) {}
  toURL() {
    return `stream:${this.tracks.map((t) => t.id).join(',')}`
  }
}

/** The module '@videosdk.live/react-native-sdk' as the app uses it. */
export const module = {
  RoomProvider: ({ children, ...props }: { children: React.ReactNode } & Record<string, unknown>) => {
    videosdk.providerProps = props
    return <>{children}</>
  },
  RTCView: (props: Record<string, unknown>) => React.createElement('RTCView', props),
  MediaStream: FakeMediaStream,
  useRoom: (callbacks: Callbacks = {}) => {
    useVersion()
    videosdk.callbacks = callbacks
    return {
      ...videosdk.room,
      localParticipant: videosdk.local,
      participants: videosdk.participants,
      isMicEnabled: videosdk.micOn,
      isCamEnabled: videosdk.camOn,
    }
  },
  useParticipant: (id: string) => {
    useVersion()
    const on = videosdk.cameras.has(id)
    return { webcamOn: on, webcamStream: on ? { track: { id: `cam-${id}` } } : null }
  },
  useMediaDevice: () => ({ getMics: async () => videosdk.mics }),
}
