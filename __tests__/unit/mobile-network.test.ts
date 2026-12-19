/**
 * The mobile network asked at registration: sent as the API's code, and a server that doesn't
 * know the field yet (refuses it with 422) still gets the rest of the profile saved.
 */
export {}

jest.doMock('../../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'https://api.kdcplus.com/api/v1', timeoutMs: 2000 },
  LIVE: true,
}))

const { saveProfile } = require('../../src/services/live/me') as typeof import('../../src/services/live/me')
const { useSession } = require('../../src/store/session') as typeof import('../../src/store/session')
const { networkCode, networkLabel } = require('../../src/domain/mobileNetwork') as typeof import('../../src/domain/mobileNetwork')

const ME = { patientId: 1, code: 'KP1', selfMemberId: 2, name: 'Asha Sharma', mobile: '9849042187', email: null, city: null, dob: '1991-03-14', age: 35, gender: 'female', bloodGroup: null, photoFileId: null, consentGiven: true, profileCompleted: true, memberSince: '2026-12-07' }
const form = { name: 'Asha Sharma', dob: '14 Mar 1991', gender: 'Female', email: '', bloodGroup: '', mobileNetwork: 'Vi' }

const realFetch = global.fetch
let bodies: Record<string, unknown>[] = []
function serve(...replies: [number, unknown][]) {
  bodies = []
  global.fetch = jest.fn(async (_url: string, init: { body?: string }) => {
    bodies.push(JSON.parse(init.body ?? '{}'))
    const [status, json] = replies.shift()!
    return { status, json: async () => json }
  }) as unknown as typeof fetch
}

beforeEach(() => useSession.getState().signIn('tok', '9849042187'))
afterEach(() => {
  global.fetch = realFetch
})

describe('mobile network', () => {
  it('maps between the shown names and the API codes', () => {
    expect(networkCode('Vi')).toBe('vi')
    expect(networkCode('BSNL')).toBe('bsnl')
    expect(networkCode('')).toBeUndefined()
    expect(networkLabel('airtel')).toBe('Airtel')
    expect(networkLabel(null)).toBe('')
  })

  it('sends the code and reads it back', async () => {
    serve([200, { code: 1, message: 'ok', data: { ...ME, mobileNetwork: 'vi' }, errors: null }])
    const profile = await saveProfile(form, 'v1')
    expect(bodies[0]).toMatchObject({ mobileNetwork: 'vi', consent: true, consentNoticeVersion: 'v1' })
    expect(profile.mobileNetwork).toBe('Vi')
  })

  it('saves the rest when the server does not know the field yet', async () => {
    serve(
      [422, { code: 0, message: 'Validation failed', data: null, errors: { mobileNetwork: ['property mobileNetwork should not exist'] } }],
      [200, { code: 1, message: 'ok', data: ME, errors: null }],
    )
    const profile = await saveProfile(form, 'v1')
    expect(bodies).toHaveLength(2)
    expect(bodies[1]).not.toHaveProperty('mobileNetwork')
    expect(bodies[1]).toMatchObject({ name: 'Asha Sharma', consent: true })
    expect(profile.name).toBe('Asha Sharma')
  })

  it('drops each newer field the server refuses, one at a time', async () => {
    serve(
      [422, { code: 0, message: 'Validation failed', data: null, errors: { mobileNetwork: ['property mobileNetwork should not exist'] } }],
      [422, { code: 0, message: 'Validation failed', data: null, errors: { state: ['property state should not exist'] } }],
      [200, { code: 1, message: 'ok', data: ME, errors: null }],
    )
    await saveProfile({ ...form, state: 'Telangana', city: 'Warangal' }, 'v1')
    expect(bodies[0]).toMatchObject({ mobileNetwork: 'vi', state: 'Telangana', city: 'Warangal' })
    expect(bodies[2]).toMatchObject({ city: 'Warangal' })
    expect(bodies[2]).not.toHaveProperty('state')
    expect(bodies[2]).not.toHaveProperty('mobileNetwork')
  })

  it('still reports other validation errors', async () => {
    serve([422, { code: 0, message: 'Validation failed', data: null, errors: { email: ['email must be an email'] } }])
    await expect(saveProfile(form, 'v1')).rejects.toMatchObject({ field: 'email' })
    expect(bodies).toHaveLength(1)
  })
})
