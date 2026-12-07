/**
 * Nearby doctors: the directory is asked with the patient's city (`near`) and the rest of their
 * state (`region`), an older server that refuses those is asked again without them, and the
 * results are grouped city → state → everyone else.
 */
export {}

jest.doMock('../../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'https://api.kdcplus.com/api/v1', timeoutMs: 2000 },
  LIVE: true,
}))

const live = require('../../src/services/live/doctors') as typeof import('../../src/services/live/doctors')
const { useProfile, NO_PROFILE } = require('../../src/store/profile') as typeof import('../../src/store/profile')
const { groupByPlace, nearbyFirst } = require('../../src/domain/nearby') as typeof import('../../src/domain/nearby')
const { NO_FILTERS } = require('../../src/domain/doctorSearch') as typeof import('../../src/domain/doctorSearch')

const row = (code: string, city: string, nearby?: boolean) => ({
  code, name: `Dr. ${code}`, title: null, gender: 'female', photoUrl: null, qualification: 'MBBS', specialty: null, subSpecialty: null,
  experienceYears: 5, languages: [], hospital: null, locality: null, city, nearby, fees: { video: 300, audio: 200, clinic: null },
  modes: ['video'], rating: 4.5, reviews: 1, consults: 1, distanceKm: null, onLeave: false, availableToday: true, availableNow: false,
})

const realFetch = global.fetch
let urls: string[] = []
function serve(...replies: [number, unknown][]) {
  urls = []
  global.fetch = jest.fn(async (url: string) => {
    urls.push(decodeURIComponent(url))
    const [status, json] = replies.shift()!
    return { status, json: async () => json }
  }) as unknown as typeof fetch
}
const ok = (rows: unknown[]) => [200, { code: 1, message: 'ok', data: { rows, total: rows.length }, errors: null }] as [number, unknown]

beforeEach(() => {
  live.resetPlaceSupport()
  useProfile.getState().setProfile({ ...NO_PROFILE, id: 'KP1', city: 'Karimnagar', state: 'Telangana' })
})
afterEach(() => {
  global.fetch = realFetch
})

describe('nearby doctors', () => {
  it('sends the city as near and the rest of the state as region', async () => {
    expect(live.placeParams()).toMatchObject({ near: 'Karimnagar' })
    expect(live.placeParams().region).toContain('Hyderabad')
    expect(live.placeParams().region).not.toContain('Karimnagar')
    serve(ok([row('D1', 'Karimnagar', true)]))
    const found = await live.searchDoctors({ text: '', filters: NO_FILTERS, sort: 'Rating' })
    expect(urls[0]).toContain('near=Karimnagar')
    expect(urls[0]).toContain('region=Hyderabad')
    expect(found[0]).toMatchObject({ nearby: true, city: 'Karimnagar' })
  })

  it('sends nothing without a city', () => {
    useProfile.getState().setProfile({ ...NO_PROFILE, id: 'KP1' })
    expect(live.placeParams()).toEqual({})
  })

  it('asks again without the place when the server does not know it yet, and stops sending it', async () => {
    serve(
      [422, { code: 0, message: 'Validation failed', data: null, errors: { near: ['property near should not exist'] } }],
      ok([row('D1', 'Hyderabad')]),
      ok([]),
    )
    const found = await live.searchDoctors({ text: '', filters: NO_FILTERS, sort: 'Relevance' })
    expect(found).toHaveLength(1)
    expect(urls[1]).not.toContain('near=')
    await live.loadFeatured()
    expect(urls[2]).not.toContain('near=')
  })

  it('groups the patient’s city, then their state, then everyone else', () => {
    const docs = [row('A', 'Bengaluru'), row('B', 'Hyderabad'), row('C', 'Karimnagar', true), row('D', 'karimnagar')].map((r) => live.toDoctor(r as never))
    const groups = groupByPlace(docs, { city: 'Karimnagar', state: 'Telangana' })
    expect(groups.map((g) => [g.title, g.doctors.map((d) => d.id)])).toEqual([
      ['Near you in Karimnagar', ['C', 'D']],
      ['Elsewhere in Telangana', ['B']],
      ['More doctors · consult online', ['A']],
    ])
    expect(groupByPlace(docs, {})).toEqual([{ key: 'rest', title: '', doctors: docs }])
    expect(nearbyFirst(docs, { city: 'Karimnagar' }).map((d) => d.id)).toEqual(['C', 'D', 'A', 'B'])
  })

  it('sends the area and its point, and groups the area first', () => {
    useProfile.getState().setProfile({ ...NO_PROFILE, id: 'KP1', city: 'Hyderabad', state: 'Telangana', area: 'Miyapur' })
    expect(live.placeParams()).toMatchObject({ near: 'Hyderabad', area: 'Miyapur', lat: 17.4968, lng: 78.3614 })
    const docs = [row('A', 'Hyderabad'), { ...row('B', 'Hyderabad'), locality: 'Miyapur' }, { ...row('C', 'Hyderabad'), distanceKm: 2.1 }].map((r) => live.toDoctor(r as never))
    const groups = groupByPlace(docs, { city: 'Hyderabad', state: 'Telangana', area: 'Miyapur' })
    expect(groups.map((g) => [g.title, g.doctors.map((d) => d.id)])).toEqual([
      ['In your area · Miyapur', ['B', 'C']],
      ['More in Hyderabad, closest first', ['A']],
    ])
  })

  it('drops only the area when the server does not know it yet', async () => {
    useProfile.getState().setProfile({ ...NO_PROFILE, id: 'KP1', city: 'Hyderabad', state: 'Telangana', area: 'Miyapur' })
    serve([422, { code: 0, message: 'Validation failed', data: null, errors: { area: ['property area should not exist'] } }], ok([]))
    await live.searchDoctors({ text: '', filters: NO_FILTERS, sort: 'Distance' })
    expect(urls[1]).not.toContain('area=')
    expect(urls[1]).toContain('near=Hyderabad')
    expect(urls[1]).toContain('lat=17.4968')
    expect(urls[1]).toContain('sort=distance')
  })

  it('lists the fixed departments, each with a directory slug', () => {
    const { DEPARTMENTS, departmentSlug } = require('../../src/domain/departments') as typeof import('../../src/domain/departments')
    expect(DEPARTMENTS).toHaveLength(16)
    expect(departmentSlug('General Physician')).toBe('general-medicine')
    expect(new Set(DEPARTMENTS.map((d) => d.id)).size).toBe(16)
  })
})
