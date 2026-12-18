/** Which call credentials the app can join with: VideoSDK only (LiveKit was replaced in the app). */
import { callableMedia } from '../../src/services/live/consultations'

const base = { url: 'https://api.videosdk.live', roomId: 'abcd-efgh-ijkl', token: 't', expiresAt: '2026-11-23T12:00:00Z' }

test('VideoSDK credentials are joinable; LiveKit, none and incomplete ones are not', () => {
  expect(callableMedia({ ...base, provider: 'videosdk', participantId: 'p', mode: 'audio' })).toMatchObject({ roomId: 'abcd-efgh-ijkl' })
  expect(callableMedia({ ...base, provider: 'livekit' })).toBeNull()
  expect(callableMedia({ ...base, provider: 'none' })).toBeNull()
  expect(callableMedia({ ...base, provider: 'videosdk', token: '' })).toBeNull()
  expect(callableMedia(null)).toBeNull()
})

test('a call-quality sample is the loss since the last one and the worst round trip', () => {
  const { qualitySample } = require('../../src/services/live/consultations') as typeof import('../../src/services/live/consultations')
  const first = qualitySample(null, [{ totalPackets: 990, packetsLost: 10, rtt: 80 }, { totalPackets: 0, rtt: 120 }])
  expect(first.sample).toEqual({ packetLossPct: 1, latencyMs: 120 })
  expect(qualitySample(first.count, [{ totalPackets: 1990, packetsLost: 10 }]).sample).toEqual({ packetLossPct: 0, latencyMs: 0 })
  expect(qualitySample(null, []).sample).toBeNull()
})
