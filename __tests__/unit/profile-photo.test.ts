/* eslint-disable @typescript-eslint/no-require-imports */
const patch = jest.fn()
const upload = jest.fn()
const download = jest.fn()
jest.doMock('../../src/services/live/http', () => ({ api: { patch, get: jest.fn() }, upload, download }))
const { saveProfile } = require('../../src/services/live/me') as typeof import('../../src/services/live/me')
const { useProfile } = require('../../src/store/profile') as typeof import('../../src/store/profile')

const me = { patientId: 1, code: 'P1', selfMemberId: 2, name: 'Jay', mobile: '9000000000', email: null, city: null, dob: '2000-01-01', age: 26, gender: 'male', bloodGroup: null, consentGiven: true, profileCompleted: true, memberSince: '2026-01-01' }
const form = { name: 'Jay', dob: '2000-01-01', gender: 'Male', email: '', bloodGroup: '', mobileNetwork: '', state: '', area: '' }

it('uploads a picked photo as an avatar and saves it with the profile', async () => {
  upload.mockResolvedValue({ id: 77 })
  patch.mockResolvedValue({ ...me, photoFileId: 77 })
  const saved = await saveProfile(form, false, { name: 'me.jpg', uri: 'file:///me.jpg', kind: 'image' } as never)
  expect(upload).toHaveBeenCalledWith('avatar', expect.objectContaining({ uri: 'file:///me.jpg' }))
  expect(patch.mock.calls[0][1]).toMatchObject({ photoFileId: 77 })
  expect(saved.photo).toBe('file:///me.jpg')
  expect(download).not.toHaveBeenCalled() // already have it
})

it('fetches a saved photo it has not seen, and shows it once loaded', async () => {
  download.mockResolvedValue({ dataUri: 'data:image/jpeg;base64,AA' })
  patch.mockResolvedValue({ ...me, photoFileId: 90 })
  await saveProfile(form)
  expect(download).toHaveBeenCalledWith('files/90/content', 'photo')
  await new Promise((r) => setTimeout(r, 0))
  expect(useProfile.getState().profile.photo).toBe('data:image/jpeg;base64,AA')
})
