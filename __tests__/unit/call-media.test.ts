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
