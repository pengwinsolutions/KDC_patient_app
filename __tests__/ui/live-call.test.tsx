/**
 * The live consultation call (VideoSDK), on the controllable stand-in in test-support/videosdk.tsx:
 * joining, waiting for the doctor, the controls, drops and reconnections, permissions, the end.
 */
import React from 'react'
import { Alert, Linking, PermissionsAndroid, Platform } from 'react-native'
import { act } from 'react-test-renderer'
import { cleanup, press, render, textOf } from '../../test-utils/harness'
import { emitRoom, joinRoom, resetVideoSDK, updateVideoSDK, videosdk } from '../../test-support/videosdk'
import { LiveCall } from '../../src/call/LiveCall'

const mockReportConnection = jest.fn(async (_code: string, _event: string) => undefined)
jest.mock('../../src/services/live/consultations', () => ({ reportConnection: (code: string, event: string) => mockReportConnection(code, event) }))

const media = { provider: 'videosdk', url: 'https://api.videosdk.live', roomId: 'abcd-efgh-ijkl', token: 'join-token', expiresAt: '2026-11-23T12:00:00Z', participantId: 'patient-7' }
const doctor = { name: 'Dr. Arjun Mehta', specialty: 'Cardiologist' }

beforeEach(() => {
  resetVideoSDK()
  mockReportConnection.mockClear()
})
afterEach(async () => {
  jest.restoreAllMocks()
  await cleanup()
})

async function call(props: Partial<React.ComponentProps<typeof LiveCall>> = {}) {
  const handlers = { onLeave: jest.fn(), onFinished: jest.fn() }
  const r = await render(<LiveCall media={media} mode="video" code="KDC-AP-1" doctor={doctor} selfName="Priya Sharma" startedAt={null} ended={false} {...handlers} {...props} />)
  return { r, ...handlers }
}
const run = async (f: () => void) => act(async () => f())
const views = (r: Awaited<ReturnType<typeof render>>) => r.root.findAll((n) => (n.type as unknown) === 'RTCView')
const doctorJoins = () =>
  run(() => {
    updateVideoSDK(() => {
      videosdk.participants.set('doctor-3', { id: 'doctor-3', local: false })
      videosdk.cameras.add('doctor-3')
    })
    emitRoom('onParticipantJoined', { id: 'doctor-3' })
  })

test('video: joins with the server’s credentials and waits for the doctor, showing the patient’s own preview', async () => {
  videosdk.cameras.add('patient-7')
  const { r } = await call()
  expect(videosdk.providerProps).toMatchObject({
    token: 'join-token',
    joinWithoutUserInteraction: true,
    config: { roomId: 'abcd-efgh-ijkl', participantId: 'patient-7', participantName: 'Priya Sharma', micEnabled: true, camEnabled: true },
  })
  expect(textOf(r.root)).toContain('Connecting…')
  await run(joinRoom)
  expect(textOf(r.root)).toContain('Waiting for Dr. Arjun Mehta to join')
  expect(views(r).map((v) => [v.props.streamURL, v.props.setMirror])).toEqual([['stream:cam-patient-7', true]])
})

test('the doctor’s video fills the screen once they join, and the call clock starts; when they leave it says so', async () => {
  videosdk.cameras.add('patient-7')
  const { r } = await call({ startedAt: Date.now() - 65_000 })
  await run(joinRoom)
  await doctorJoins()
  expect(views(r).map((v) => v.props.streamURL)).toEqual(['stream:cam-doctor-3', 'stream:cam-patient-7'])
  expect(textOf(r.root)).not.toContain('Waiting for')
  expect(textOf(r.root)).toMatch(/01:0[56]/)

  await run(() => {
    updateVideoSDK(() => videosdk.participants.delete('doctor-3'))
    emitRoom('onParticipantLeft', { id: 'doctor-3' }, { message: 'left', code: 0 })
  })
  expect(textOf(r.root)).toContain('Dr. Arjun Mehta left the call')
})

test('mute, camera, switch camera and speaker drive the room and the audio route', async () => {
  const { r } = await call()
  await run(joinRoom)
  expect(videosdk.room.changeMic).toHaveBeenLastCalledWith('SPEAKER_PHONE')
  await press(r.root, 'Mute')
  expect(videosdk.room.muteMic).toHaveBeenCalled()
  await press(r.root, 'Unmute')
  expect(videosdk.room.unmuteMic).toHaveBeenCalled()
  await press(r.root, 'Switch camera')
  expect(videosdk.room.changeCam).toHaveBeenCalledWith()
  await press(r.root, 'Turn camera off')
  expect(videosdk.room.disableCam).toHaveBeenCalled()
  await expect(press(r.root, 'Switch camera')).rejects.toThrow(/No pressable/)
  await press(r.root, 'Speaker on')
  expect(videosdk.room.changeMic).toHaveBeenLastCalledWith('EARPIECE')
})

test('audio: joins with the camera off, no camera controls, and the sound starts at the earpiece', async () => {
  const { r } = await call({ mode: 'audio' })
  expect(videosdk.providerProps).toMatchObject({ config: { camEnabled: false, micEnabled: true } })
  await run(joinRoom)
  await expect(press(r.root, 'Turn camera off')).rejects.toThrow(/No pressable/)
  await expect(press(r.root, 'Switch camera')).rejects.toThrow(/No pressable/)
  expect(views(r)).toHaveLength(0)
  expect(videosdk.room.changeMic).toHaveBeenLastCalledWith('EARPIECE')
})

test('a dropped call is reported once, shown as reconnecting, and reported again when it comes back', async () => {
  const { r } = await call()
  await run(joinRoom)
  await run(() => emitRoom('onRoomStateChanged', { roomState: 'RECONNECTING' }))
  await run(() => emitRoom('onRoomStateChanged', { roomState: 'RECONNECTING' }))
  expect(mockReportConnection.mock.calls).toEqual([['KDC-AP-1', 'dropped']])
  expect(textOf(r.root)).toContain('Reconnecting…')
  expect(textOf(r.root)).toContain('Weak')
  await run(() => emitRoom('onRoomStateChanged', { roomState: 'CONNECTED' }))
  expect(mockReportConnection).toHaveBeenLastCalledWith('KDC-AP-1', 'reconnected')
  await run(() => emitRoom('onRoomStateChanged', { roomState: 'FAILED' }))
  expect(mockReportConnection).toHaveBeenLastCalledWith('KDC-AP-1', 'dropped')
})

test('a connection lost for good says so and offers Rejoin', async () => {
  const onRejoin = jest.fn()
  const { r } = await call({ onRejoin })
  await run(joinRoom)
  await run(() => emitRoom('onRoomStateChanged', { roomState: 'RECONNECTING' }))
  await expect(press(r.root, 'Rejoin')).rejects.toThrow(/No pressable/)
  await run(() => emitRoom('onRoomStateChanged', { roomState: 'FAILED' }))
  expect(textOf(r.root)).toContain('Connection lost')
  expect(textOf(r.root)).not.toContain('Reconnecting')
  await press(r.root, 'Rejoin')
  expect(onRejoin).toHaveBeenCalledTimes(1)
})

test('a weak network shows on the badge', async () => {
  const { r } = await call()
  await run(joinRoom)
  expect(textOf(r.root)).toContain('HD')
  await run(() => emitRoom('onQualityLimitation', { type: 'bandwidth', state: 'detected', timestamp: 1 }))
  expect(textOf(r.root)).toContain('Weak')
  await run(() => emitRoom('onQualityLimitation', { type: 'bandwidth', state: 'resolved', timestamp: 2 }))
  expect(textOf(r.root)).not.toContain('Weak')
})

test('hanging up leaves the room once and isn’t reported as a drop; an ended consultation leaves too', async () => {
  const left = await call()
  await run(joinRoom)
  // The red button asks first and says how to come back; confirming leaves.
  const ask = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.find((b) => b.text === 'Leave call')?.onPress?.())
  await press(left.r.root, 'Leave call')
  expect(ask.mock.calls[0][1]).toMatch(/rejoin/i)
  ask.mockRestore()
  expect(left.onLeave).toHaveBeenCalled()
  await run(() => emitRoom('onRoomLeft', { message: 'left', code: 0 }))
  expect(mockReportConnection).not.toHaveBeenCalled()
  await cleanup()
  expect(videosdk.room.leave).toHaveBeenCalledTimes(1)

  resetVideoSDK()
  let end = () => undefined as void
  const onFinished = jest.fn()
  function Consultation() {
    const [ended, setEnded] = React.useState(false)
    end = () => setEnded(true)
    return <LiveCall media={media} mode="video" code="KDC-AP-1" doctor={doctor} startedAt={null} ended={ended} onLeave={jest.fn()} onFinished={onFinished} />
  }
  const r = await render(<Consultation />)
  await run(joinRoom)
  await run(() => end())
  expect(videosdk.room.leave).toHaveBeenCalledTimes(1)
  await press(r.root, 'Continue')
  expect(onFinished).toHaveBeenCalled()
  await cleanup()
  expect(videosdk.room.leave).toHaveBeenCalledTimes(1)
})

test('already over: never joins', async () => {
  await call({ ended: true })
  expect(videosdk.providerProps).toMatchObject({ joinWithoutUserInteraction: false })
})

test('Android: without camera and microphone permission it explains and offers Settings, and never joins', async () => {
  jest.replaceProperty(Platform, 'OS', 'android')
  jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
    'android.permission.RECORD_AUDIO': 'denied',
    'android.permission.CAMERA': 'never_ask_again',
  } as never)
  const { r } = await call()
  expect(textOf(r.root)).toContain('Camera and microphone are off')
  expect(videosdk.providerProps).toBeNull()
  const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined)
  await press(r.root, 'Open Settings')
  expect(settings).toHaveBeenCalled()
})
