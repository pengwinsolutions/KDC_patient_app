/**
 * The live consultation call (VideoSDK). The waiting room hands over the credentials the server
 * issued; this asks for permissions, joins the room, and shows the doctor, the patient's own
 * preview and the controls. Drops and reconnections are reported to the server.
 */
import React from 'react'
import { Alert, Linking } from 'react-native'
import { MediaStream, RTCView, RoomProvider, useMediaDevice, useParticipant, useRoom } from '@videosdk.live/react-native-sdk'
import { Div, P, Span } from '../components/primitives/index'
import { Mic, MicOff, PhoneOff, RefreshCw, ShieldCheck, SignalHigh, Video, VideoOff, Volume2, Wifi } from '../components/primitives/icons'
import { Screen, DEVICE } from '../components/ui/Screen'
import { Button, IconButton } from '../components/ui/Button'
import { Avatar, VerifiedMark } from '../components/ui/Display'
import { formatTimer } from '../domain/schedule'
import { QUALITY_SAMPLE_MS, qualitySample, reportConnection, reportQuality, type MediaCredentials, type PacketCount, type StreamStats } from '../services/live/consultations'
import { requestCallPermissions, type CallMode } from './permissions'
import { SelfViewFrame } from './SelfViewFrame';
import { useHardwareBack } from '../hooks/useHardwareBack'

export interface CallPeer {
  name: string
  specialty: string
  photo?: string
}

interface LiveCallProps {
  media: MediaCredentials
  mode: CallMode
  /** The appointment code, for reporting drops to the server. */
  code: string
  doctor: CallPeer
  /** The patient's name, as the doctor sees it in the room. */
  selfName?: string
  /** Server time the consultation started (the doctor's clock), when known. */
  startedAt: number | null
  /** The server says the consultation is over. */
  ended: boolean
  /** The doctor is late: choose another time for free. Shown until they're on the call. */
  onReschedule?: () => void
  /** The connection is gone for good: join again with fresh credentials. */
  onRejoin?: () => void
  /** Leave the call (and the waiting room). */
  onLeave: () => void
  /** After the consultation ended: on to feedback. */
  onFinished: () => void
}

export function LiveCall(props: LiveCallProps) {
  const [permission, setPermission] = React.useState<'checking' | 'granted' | 'denied'>('checking')
  const [attempt, setAttempt] = React.useState(0)
  React.useEffect(() => {
    let live = true
    requestCallPermissions(props.mode).then((p) => live && setPermission(p), () => live && setPermission('denied'))
    return () => {
      live = false
    }
  }, [props.mode, attempt])

  if (permission === 'checking') return <CallMessage title="Getting your call ready…" />
  if (permission === 'denied') {
    return (
      <CallMessage
        title={props.mode === 'video' ? 'Camera and microphone are off' : 'Microphone is off'}
        body={`KDC+ needs ${props.mode === 'video' ? 'your camera and microphone' : 'your microphone'} for the consultation. Allow ${props.mode === 'video' ? 'them' : 'it'} in Settings, then try again.`}
        primary={{ label: 'Open Settings', onClick: () => void Linking.openSettings() }}
        secondary={{ label: 'Try again', onClick: () => setAttempt((n) => n + 1) }}
        onLeave={props.onLeave}
      />
    )
  }
  const { media, mode } = props
  return (
    <RoomProvider
      config={{
        roomId: media.roomId,
        participantId: media.participantId,
        participantName: props.selfName || 'Patient',
        micEnabled: true,
        camEnabled: mode === 'video',
        defaultCamera: 'front',
      }}
      token={media.token}
      // Joins as the provider mounts (the SDK's way: a join() from a mount effect fails). Not
      // when the consultation is already over.
      joinWithoutUserInteraction={!props.ended}
    >
      <CallStage {...props} />
    </RoomProvider>
  )
}

type Link = 'connecting' | 'connected' | 'reconnecting' | 'lost'

/** Inside the room: the picture, the state and the controls. */
function CallStage({ mode, code, doctor, startedAt, ended, onReschedule, onRejoin, onLeave, onFinished }: LiveCallProps) {
  const [link, setLink] = React.useState<Link>('connecting')
  const [weak, setWeak] = React.useState(false)
  const [connectedAt, setConnectedAt] = React.useState<number | null>(null)
  const [doctorLeft, setDoctorLeft] = React.useState(false)
  // A phone call is held to the ear; a video call is watched, so it's on the speaker.
  const [speaker, setSpeaker] = React.useState(mode === 'video')
  /** Whether a drop was reported and not yet followed by "reconnected". */
  const dropped = React.useRef(false)
  /** The patient left (or the consultation ended): the room closing isn't a drop. */
  const leaving = React.useRef(false)

  const reportDrop = React.useCallback(() => {
    if (leaving.current || dropped.current) return
    dropped.current = true
    void reportConnection(code, 'dropped').catch(() => undefined)
  }, [code])

  const room = useRoom({
    onRoomJoined: () => {
      setLink('connected')
      setConnectedAt((t) => t ?? Date.now())
    },
    onRoomStateChanged: ({ roomState }) => {
      if (leaving.current) return
      if (roomState === 'RECONNECTING') {
        setLink('reconnecting')
        reportDrop()
      } else if (roomState === 'CONNECTED') {
        setLink('connected')
        setConnectedAt((t) => t ?? Date.now())
        if (dropped.current) {
          dropped.current = false
          void reportConnection(code, 'reconnected').catch(() => undefined)
        }
      } else if (roomState === 'FAILED' || roomState === 'DISCONNECTED') {
        setLink('lost')
        reportDrop()
      }
    },
    onRoomLeft: () => {
      if (leaving.current) return
      setLink('lost')
      reportDrop()
    },
    onParticipantJoined: () => setDoctorLeft(false),
    onParticipantLeft: () => setDoctorLeft(true),
    onQualityLimitation: ({ state }) => setWeak(state === 'detected'),
  })
  const { getMics } = useMediaDevice()

  const localId = room.localParticipant?.id
  const remoteIds = [...(room.participants?.values() ?? [])].filter((p) => !p.local && p.id !== localId).map((p) => p.id)
  const doctorId = remoteIds[0]
  // Call quality for the admin's history and figures: sampled from the doctor's incoming streams.
  const doctorStreams = useParticipant(doctorId ?? '')
  const doctorRef = React.useRef(doctorStreams)
  doctorRef.current = doctorStreams
  React.useEffect(() => {
    if (link !== 'connected' || !doctorId || ended) return
    let prev: PacketCount | null = null
    const tick = async () => {
      const p = doctorRef.current as unknown as { getAudioStats?: () => Promise<StreamStats[]>; getVideoStats?: () => Promise<StreamStats[]> }
      if (typeof p.getAudioStats !== 'function') return
      const [audio, video] = await Promise.all([
        p.getAudioStats().catch(() => []),
        typeof p.getVideoStats === 'function' ? p.getVideoStats().catch(() => []) : Promise.resolve([]),
      ])
      const { sample, count } = qualitySample(prev, [...(audio ?? []), ...(video ?? [])])
      prev = count
      if (sample) await reportQuality(code, sample).catch(() => undefined)
    }
    const timer = setInterval(() => void tick().catch(() => undefined), QUALITY_SAMPLE_MS)
    return () => clearInterval(timer)
  }, [link, doctorId, ended, code])

  // Tap the small tile to swap: your camera full screen, the doctor in the tile.
  const [swapped, setSwapped] = React.useState(false)
  const doctorPresent = remoteIds.length > 0
  const joined = link !== 'connecting'

  // Leave the room exactly once: on hanging up, when the consultation ends, or on leaving the screen.
  const leaveRef = React.useRef(room.leave)
  leaveRef.current = room.leave
  const leaveRoom = React.useCallback(() => {
    if (leaving.current) return
    leaving.current = true
    void Promise.resolve()
      .then(() => leaveRef.current())
      .catch(() => undefined)
  }, [])
  React.useEffect(() => {
    if (ended) leaveRoom()
  }, [ended, leaveRoom])
  React.useEffect(() => leaveRoom, [leaveRoom])

  // The audio route: the loudspeaker or the earpiece (once in the room; the SDK rejects it before).
  React.useEffect(() => {
    if (!joined || ended) return
    let live = true
    getMics().then(
      (devices) => {
        const wanted = speaker ? /speaker/i : /earpiece|receiver/i
        const device = devices.find((d) => wanted.test(d.deviceId) || wanted.test(d.label))
        if (live && device) void room.changeMic(device.deviceId).catch(() => undefined)
      },
      () => undefined,
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-route only when the choice or the connection changes
  }, [speaker, joined, ended])

  const micOn = room.isMicEnabled
  const camOn = room.isCamEnabled
  const leave = () => {
    leaveRoom()
    onLeave()
  }
  const finish = onFinished
  // Leaving by accident (the red button or Android back) asks first, and says how to come back.
  const confirmLeave = () =>
    Alert.alert('Leave the call?', 'The consultation keeps running. You can rejoin from Home or your appointment until the doctor ends it.', [
      { text: 'Stay', style: 'cancel' },
      { text: 'Leave call', style: 'destructive', onPress: leave },
    ])
  useHardwareBack(() => {
    if (ended) finish()
    else confirmLeave()
  })

  const status = ended
    ? 'The consultation has ended'
    : link === 'lost'
      ? 'Connection lost'
    : link === 'reconnecting'
      ? 'Reconnecting…'
      : link === 'connecting'
        ? 'Connecting…'
        : doctorPresent
          ? null
          : doctorLeft
            ? `${doctor.name} left the call. Waiting for them to rejoin…`
            : `Waiting for ${doctor.name} to join`
  const seconds = useCallSeconds(doctorPresent ? (startedAt ?? connectedAt) : null)
  const poor = weak || link === 'reconnecting' || link === 'lost'

  const controls = (
    <Div className="flex-row items-center justify-center gap-3 rounded-[26px] bg-white/10 p-2.5 ring-1 ring-inset ring-white/14">
      <IconButton size={56} tone={micOn ? 'glass' : 'glassActive'} label={micOn ? 'Mute' : 'Unmute'} onClick={() => void (micOn ? room.muteMic() : room.unmuteMic()).catch(() => undefined)}>
        {micOn ? <Mic className="h-[22px] w-[22px]" strokeWidth={2.1} /> : <MicOff className="h-[22px] w-[22px]" strokeWidth={2.1} />}
      </IconButton>
      {mode === 'video' && (
        <IconButton size={56} tone={camOn ? 'glass' : 'glassActive'} label={camOn ? 'Turn camera off' : 'Turn camera on'} onClick={() => void (camOn ? room.disableCam() : room.enableCam()).catch(() => undefined)}>
          {camOn ? <Video className="h-[22px] w-[22px]" strokeWidth={2.1} /> : <VideoOff className="h-[22px] w-[22px]" strokeWidth={2.1} />}
        </IconButton>
      )}
      {mode === 'video' && camOn && (
        <IconButton size={56} tone="glass" label="Switch camera" onClick={() => void room.changeCam().catch(() => undefined)}>
          <RefreshCw className="h-[22px] w-[22px]" strokeWidth={2.1} />
        </IconButton>
      )}
      <IconButton size={56} tone={speaker ? 'glassActive' : 'glass'} label={speaker ? 'Speaker on' : 'Speaker off'} onClick={() => setSpeaker((s) => !s)}>
        <Volume2 className="h-[22px] w-[22px]" strokeWidth={2.1} />
      </IconButton>
      <IconButton size={56} tone="danger" label="Leave call" onClick={confirmLeave}>
        <PhoneOff className="h-[22px] w-[22px]" strokeWidth={2.2} />
      </IconButton>
    </Div>
  )

  const header = (
    <Div className="absolute inset-x-0 px-5" style={{ top: DEVICE.safeTop + 2 }}>
      <Div className="flex-row items-start justify-between">
        <Div className="min-w-0 flex-1">
          <Div className="flex-row items-center gap-1.5">
            <P className="truncate text-title-sm text-white">{doctor.name}</P>
            <VerifiedMark size={15} />
          </Div>
          <P className="truncate text-body-sm text-white/78">{doctor.specialty}</P>
        </Div>
        <Div className="flex-row shrink-0 items-center gap-2">
          <Span className="flex-row items-center gap-1.5 rounded-chip bg-black/30 px-2.5 py-1.5">
            {poor ? <Wifi className="h-[13px] w-[13px] text-caution-400" strokeWidth={2.6} /> : <SignalHigh className="h-[13px] w-[13px] text-vital-500" strokeWidth={2.6} />}
            <Span className="text-caption font-semibold text-white">{poor ? 'Weak' : mode === 'video' ? 'HD' : 'HD voice'}</Span>
          </Span>
          {seconds !== null && (
            <Span className="flex-row items-center gap-1.5 rounded-chip bg-black/30 px-2.5 py-1.5 tabular-nums">
              <Span className="h-[6px] w-[6px] rounded-full bg-critical-500" />
              <Span className="text-caption font-bold text-white">{formatTimer(seconds)}</Span>
            </Span>
          )}
        </Div>
      </Div>
      <Div className="mt-3 self-start flex-row items-center gap-1.5 rounded-chip bg-vital-600/22 px-2.5 py-1.5 ring-1 ring-inset ring-vital-500/30">
        <ShieldCheck className="h-[12px] w-[12px] text-vital-400" strokeWidth={2.6} />
        <Span className="text-[10.5px] font-semibold text-vital-100">Private, encrypted call</Span>
      </Div>
    </Div>
  )

  const footer = (
    <Div className="absolute inset-x-0 px-5" style={{ bottom: DEVICE.safeBottom + 14 }}>
      {link === 'lost' && onRejoin && !ended && (
        <Button className="mb-3" onClick={onRejoin}>Rejoin</Button>
      )}
      {onReschedule && !ended && !doctorPresent && (
        <Button variant="secondary" className="mb-3" onClick={onReschedule}>Doctor hasn’t joined? Reschedule for free</Button>
      )}
      {ended ? <Button onClick={finish} variant="success">Continue</Button> : controls}
    </Div>
  )

  if (mode === 'audio') {
    return (
      <Screen background="bg-brand-deep" padTop={false} padBottom={false}>
        <Div className="relative h-full w-full items-center">
          {header}
          <Div className="flex-1 items-center justify-center">
            <Avatar src={doctor.photo} name={doctor.name} size={150} radius={52} className="shadow-lift" />
            <P className="mt-6 text-title-lg text-white">{doctor.name}</P>
            <P className="mt-1.5 px-8 text-center text-body-lg text-white/70">{status ?? 'On the call'}</P>
          </Div>
          {footer}
        </Div>
      </Screen>
    )
  }

  const doctorView = (url: string | null) => (
    <>
      {url && !ended ? (
        <RTCView streamURL={url} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} objectFit="cover" zOrder={0} />
      ) : (
        <Div className="absolute inset-0 items-center justify-center bg-ink-900">
          <Avatar src={doctor.photo} name={doctor.name} size={120} radius={42} />
          <P className="mt-5 px-8 text-center text-body-lg text-white/80">{status ?? `${doctor.name}’s camera is off`}</P>
        </Div>
      )}
      {status && url && (
        <Div className="absolute inset-x-0 items-center" style={{ bottom: DEVICE.safeBottom + 104 }}>
          <Span className="rounded-chip bg-black/55 px-3 py-1.5 text-body-sm font-semibold text-white">{status}</Span>
        </Div>
      )}
    </>
  )

  return (
    <Screen background="bg-black" padTop={false} padBottom={false}>
      <Div className="relative h-full w-full">
        {swapped && !ended && localId ? (
          // Your own camera full screen (a new view: Android fixes a video's layer when it's created).
          <Camera key="own-big" participantId={localId}>
            {(url) =>
              url ? (
                <RTCView streamURL={url} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} objectFit="cover" setMirror zOrder={0} />
              ) : (
                <Div className="absolute inset-0 items-center justify-center bg-ink-900">
                  <VideoOff className="h-[30px] w-[30px] text-white/60" strokeWidth={1.9} />
                  <P className="mt-3 text-body-lg text-white/80">Your camera is off</P>
                </Div>
              )
            }
          </Camera>
        ) : doctorId ? (
          <Camera key="doctor-big" participantId={doctorId}>{doctorView}</Camera>
        ) : (
          doctorView(null)
        )}
        <Div
          className="absolute inset-x-0 top-0 h-[200px]"
          style={{ experimental_backgroundImage: 'linear-gradient(180deg, rgba(5,12,20,.8) 0%, rgba(5,12,20,0) 100%)' } as never}
        />
        {header}

        {/* Small tile: your preview (or the doctor after a swap). Drag to move; tap to swap. */}
        <SelfViewFrame
          width={104}
          height={146}
          bounds={{ top: DEVICE.safeTop + 92, bottom: DEVICE.safeBottom + 104 }}
          label={swapped && !ended ? doctor.name.replace(/^Dr\.?\s*/, 'Dr. ').split(' ').slice(0, 2).join(' ') : 'You'}
          onPress={localId && !ended ? () => setSwapped((v) => !v) : undefined}
          accessibilityLabel={swapped && !ended ? `${doctor.name}’s video. Tap to make it full screen` : 'Your video. Tap to make it full screen'}
        >
          {(size) => {
            const off = (
              <Div className="h-full w-full items-center justify-center">
                <VideoOff className="h-[20px] w-[20px] text-white/60" strokeWidth={2.2} />
              </Div>
            )
            if (swapped && !ended) {
              const doctorOff = (
                <Div className="h-full w-full items-center justify-center">
                  <Avatar src={doctor.photo} name={doctor.name} size={48} radius={16} />
                </Div>
              )
              return doctorId ? (
                <Camera key="doctor-tile" participantId={doctorId}>
                  {(url) => (url && !ended ? <RTCView streamURL={url} style={size} objectFit="cover" zOrder={1} /> : doctorOff)}
                </Camera>
              ) : (
                doctorOff
              )
            }
            return localId ? (
              <Camera key="own-tile" participantId={localId}>{(url) => (url ? <RTCView streamURL={url} style={size} objectFit="cover" setMirror zOrder={1} /> : off)}</Camera>
            ) : (
              off
            )
          }}
        </SelfViewFrame>
        {footer}
      </Div>
    </Screen>
  )
}

/** A participant's camera as a stream URL for RTCView, or null while it's off. */
function Camera({ participantId, children }: { participantId: string; children: (url: string | null) => React.ReactNode }) {
  const { webcamOn, webcamStream } = useParticipant(participantId)
  const track = webcamOn ? webcamStream?.track : undefined
  const url = React.useMemo(() => (track ? new MediaStream([track]).toURL() : null), [track])
  return <>{children(url)}</>
}

/** Seconds on the call, from `since`; null until the doctor is on the call. */
function useCallSeconds(since: number | null) {
  const [now, setNow] = React.useState(Date.now())
  React.useEffect(() => {
    if (since === null) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [since])
  return since === null ? null : Math.max(0, Math.floor((now - since) / 1000))
}

/** A full-screen message in the call's colours (permissions, getting ready). */
function CallMessage({
  title,
  body,
  primary,
  secondary,
  onLeave,
}: {
  title: string
  body?: string
  primary?: { label: string; onClick: () => void }
  secondary?: { label: string; onClick: () => void }
  onLeave?: () => void
}) {
  return (
    <Screen background="bg-ink-900" padTop={false} padBottom={false}>
      <Div className="h-full w-full items-center justify-center px-8">
        <P className="text-center text-title-md text-white">{title}</P>
        {body && <P className="mt-3 text-center text-body-lg leading-[24px] text-white/70">{body}</P>}
        <Div className="mt-8 w-full gap-3">
          {primary && <Button onClick={primary.onClick}>{primary.label}</Button>}
          {secondary && (
            <Button variant="tertiary" onClick={secondary.onClick}>
              {secondary.label}
            </Button>
          )}
          {onLeave && (
            <Button variant="tertiary" onClick={onLeave}>
              Leave
            </Button>
          )}
        </Div>
      </Div>
    </Screen>
  )
}
