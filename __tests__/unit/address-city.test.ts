/**
 * The address form's "Area and city" field ("Banjara Hills, Hyderabad") also sends the city: the
 * server routes a medicine order to a pharmacy in the delivery's city, and an address without one
 * was never routed.
 */
export {}

jest.doMock('../../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'https://api.kdcplus.com/api/v1', timeoutMs: 2000 },
  LIVE: true,
}))

const { liveAddressesService } = require('../../src/services/live/account') as typeof import('../../src/services/live/account')
const { useSession } = require('../../src/store/session') as typeof import('../../src/store/session')

const VIEW = { id: 7, label: 'home', line: '8-2-293, Road No. 2', area: 'Banjara Hills', city: 'Hyderabad', pincode: '500034', phone: '9849042187', isDefault: true }
const realFetch = global.fetch
let bodies: Record<string, unknown>[] = []
beforeEach(() => {
  useSession.getState().signIn('tok', '9849042187')
  bodies = []
  global.fetch = jest.fn(async (_url: string, init: { body?: string }) => {
    bodies.push(JSON.parse(init.body ?? '{}'))
    return { status: 200, json: async () => ({ code: 1, message: 'ok', data: VIEW, errors: null }) }
  }) as unknown as typeof fetch
})
afterEach(() => {
  global.fetch = realFetch
})

const form = { label: 'Home' as const, line: '8-2-293, Road No. 2', phone: '98490 42187' }

it('sends the last part of "Area and city" as the city, and shows them together again', async () => {
  const a = await liveAddressesService.add({ ...form, area: 'Banjara Hills, Hyderabad – 500034' })
  expect(bodies[0]).toMatchObject({ area: 'Banjara Hills', city: 'Hyderabad', pincode: '500034' })
  expect(a).toMatchObject({ area: 'Banjara Hills, Hyderabad – 500034', city: 'Hyderabad' })
})

it('keeps the known city when the area names none, keeps a too-short area whole, and sends no city when none is known', async () => {
  await liveAddressesService.update({ ...form, id: '7', isDefault: true, area: 'Banjara Hills – 500034', city: 'Hyderabad' })
  expect(bodies[0]).toMatchObject({ area: 'Banjara Hills', city: 'Hyderabad' })
  await liveAddressesService.add({ ...form, area: 'AB, Hyderabad – 500034' })
  expect(bodies[1]).toMatchObject({ area: 'AB, Hyderabad' })
  await liveAddressesService.add({ ...form, area: 'Banjara Hills – 500034' })
  expect(bodies[2]).not.toHaveProperty('city')
})
