/**
 * Live lab choice by the collection address's PIN: GET /public/labs?tests= lists every lab that prices
 * the test, and with the address's pincode a second call (&method=home_collection&pincode=) tells which
 * of them collect at home there (the labs' service areas). The lab list puts those first and marks the
 * rest "lab visit only"; the collection-method screen then doesn't offer a home collection the booking
 * would refuse. The http layer is mocked: no backend is needed.
 */
import React from 'react'

jest.doMock('../../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'http://127.0.0.1:9/api/v1', timeoutMs: 2000 },
  LIVE: true,
}))
jest.doMock('../../src/navigation/navigation', () => ({
  useNav: () => require('../../test-utils/harness').nav,
  devLaunch: { active: true },
  routes: { aliases: {}, tabRoots: new Set() },
  MAIN: 'main',
  resetAction: jest.fn(),
}))
jest.doMock('@react-navigation/native', () => ({ useNavigation: () => ({ setOptions: jest.fn(), addListener: () => () => undefined }), useIsFocused: () => true }))

const lab = (code: string, name: string, price: number) => ({ code, name, locality: 'Hyderabad', nabl: { number: 'NABL MC-1', expiry: '2028-01-01' } as { number: string; expiry: string } | null, rating: 4.5, homeCollection: true, price, distanceKm: null, reportHours: 24 })
const ALL = [lab('KDC-LB-NEAR', 'Near Labs', 300), lab('KDC-LB-FAR', 'Far Labs', 250)]
const byPin = async (path: string) => (/pincode=500049/.test(path) ? [ALL[0]] : /pincode=/.test(path) ? [] : ALL)
const pub = jest.fn(byPin)
jest.doMock('../../src/services/live/http', () => {
  const actual = jest.requireActual('../../src/services/live/http')
  return { ...actual, api: { ...actual.api, pub, get: jest.fn(async () => []), post: jest.fn() } }
})

const { ServiceError } = require('../../src/services/errors') as typeof import('../../src/services/errors')
const dx = require('../../src/services/live/diagnostics') as typeof import('../../src/services/live/diagnostics')
const { useAddresses } = require('../../src/store/addresses') as typeof import('../../src/store/addresses')
const { useCatalog } = require('../../src/store/catalog') as typeof import('../../src/store/catalog')
const { useDiagnosticsDraft } = require('../../src/store/diagnosticsDraft') as typeof import('../../src/store/diagnosticsDraft')
const { CollectionMethodScreen, DiagnosticSlotScreen, LabSelectScreen } = require('../../src/screens/diagnostics') as typeof import('../../src/screens/diagnostics')
const { cleanup, press, render, resetNav, textOf } = require('../../test-utils/harness') as typeof import('../../test-utils/harness')

const TEST = 'KDC-LT-CBC'
const addresses = [
  { id: '11', label: 'Home' as const, line: 'Flat 402', area: 'Kukatpally – 500049', phone: '+91 70001 00002', isDefault: true },
  { id: '12', label: 'Office' as const, line: 'Tower B', area: 'Somewhere – 500999', phone: '+91 70001 00002', isDefault: false },
]

afterEach(cleanup)
beforeEach(() => {
  pub.mockClear()
  pub.mockImplementation(byPin)
  resetNav()
  useCatalog.setState({ labs: [], labTests: [{ id: TEST, name: 'Complete Blood Count', short: 'CBC', parameters: 24, price: 300, mrp: 400, fasting: 'No', reportIn: '24 hours', homeCollection: true, category: 'Blood', description: '', prep: [] }] })
  useAddresses.setState({ items: addresses, selectedId: '11' })
  useDiagnosticsDraft.setState({ testId: TEST, labId: '', method: 'Home Collection', time: null })
})

describe('loadLabsFor with a pincode', () => {
  it('asks which labs collect at home there and records it per pincode', async () => {
    const labs = await dx.loadLabsFor([TEST], '500049')
    expect(pub).toHaveBeenCalledWith(`public/labs?tests=${TEST}&sort=price`)
    expect(pub).toHaveBeenCalledWith(`public/labs?tests=${TEST}&sort=price&method=home_collection&pincode=500049`)
    expect(labs.map((l) => [l.id, l.homeAt])).toEqual([
      ['KDC-LB-NEAR', { '500049': true }],
      ['KDC-LB-FAR', { '500049': false }],
    ])
  })

  it('without a pincode it makes the one call; a 422 (the test needs a lab visit) means no lab collects at home', async () => {
    expect((await dx.loadLabsFor([TEST])).every((l) => l.homeAt === undefined)).toBe(true)
    expect(pub).toHaveBeenCalledTimes(1)
    pub.mockImplementation(async (path: string) => {
      if (/method=home_collection/.test(path)) throw new ServiceError('invalid', 'Some of these tests need a lab visit', 'method')
      return ALL
    })
    expect((await dx.loadLabsFor([TEST], '500049')).map((l) => l.homeAt?.['500049'])).toEqual([false, false])
  })
})

describe('the screens', () => {
  it('the lab list puts the labs that collect at the PIN first and marks the others', async () => {
    const r = await render(<LabSelectScreen />)
    const text = textOf(r.root)
    expect(text.indexOf('Near Labs')).toBeGreaterThan(-1)
    expect(text.indexOf('Near Labs')).toBeLessThan(text.indexOf('Far Labs')) // although Far Labs is cheaper
    expect(text).toContain('No home collection at 500049: lab visit only')
    expect(text.match(/No home collection at/g)).toHaveLength(1)
    expect(text).toContain('All KDC+ partner labs are NABL accredited')
  })

  it('drops the "all NABL accredited" banner when a listed lab’s accreditation has lapsed (sent without nabl)', async () => {
    pub.mockImplementation(async (path: string) => (/pincode=/.test(path) ? [] : [ALL[0], { ...ALL[1], nabl: null }]))
    const r = await render(<LabSelectScreen />)
    expect(textOf(r.root)).toContain('Far Labs')
    expect(textOf(r.root)).not.toContain('NABL accredited')
  })

  it('the method screen offers no home collection at a PIN the lab doesn’t serve, and Continue needs a method it offers', async () => {
    await dx.loadLabsFor([TEST], '500049')
    useDiagnosticsDraft.setState({ labId: 'KDC-LB-FAR' })
    const r = await render(<CollectionMethodScreen />)
    const text = textOf(r.root)
    expect(text).toContain('No home collection at 500049')
    expect(text).not.toContain('A trained phlebotomist visits your address')
    expect(text).toContain('Visit the lab')
    const cont = r.root.findAll((n) => n.props.onClick && textOf(n) === 'Continue')[0]
    expect(cont.props.disabled).toBe(true)
  })

  it('a lab that serves the PIN keeps home collection', async () => {
    await dx.loadLabsFor([TEST], '500049')
    useDiagnosticsDraft.setState({ labId: 'KDC-LB-NEAR' })
    const r = await render(<CollectionMethodScreen />)
    expect(textOf(r.root)).toContain('A trained phlebotomist visits your address')
    expect(textOf(r.root)).not.toContain('No home collection at')
  })
})

describe('labs in the patient’s city', () => {
  // Near Labs is in Hyderabad; Far Labs is in another city.
  const byCity = async (path: string) => (/city=/.test(path) ? [ALL[0]] : byPin(path))

  it('asks which labs are in the address’s city and records it per city', async () => {
    pub.mockImplementation(byCity)
    const labs = await dx.loadLabsFor([TEST], '500049', 'Hyderabad')
    expect(pub).toHaveBeenCalledWith(`public/labs?tests=${TEST}&sort=price&city=Hyderabad`)
    expect(labs.map((l) => [l.id, l.inCity])).toEqual([
      ['KDC-LB-NEAR', { hyderabad: true }],
      ['KDC-LB-FAR', { hyderabad: false }],
    ])
  })

  it('lists labs elsewhere apart, collapsed, as a lab visit in another city', async () => {
    pub.mockImplementation(byCity)
    useAddresses.setState({ items: addresses.map((a) => ({ ...a, city: 'Hyderabad' })), selectedId: '11' })
    const r = await render(<LabSelectScreen />)
    let text = textOf(r.root)
    expect(text).toContain('Near Labs')
    expect(text).toContain('Labs in other cities (1)')
    expect(text).not.toContain('Far Labs')
    await press(r.root, 'Labs in other cities (1)')
    text = textOf(r.root)
    expect(text).toContain('Far Labs')
  })

  it('says plainly when no lab in the city offers the test', async () => {
    pub.mockImplementation(async (path: string) => (/city=/.test(path) ? [] : byPin(path)))
    useAddresses.setState({ items: addresses.map((a) => ({ ...a, city: 'Hyderabad' })), selectedId: '11' })
    const r = await render(<LabSelectScreen />)
    expect(textOf(r.root)).toContain('No partner lab in Hyderabad offers this test yet')
  })
})

describe('a lab visit picked where the lab collects at home', () => {
  it('says nobody comes and offers to switch to home collection', async () => {
    await dx.loadLabsFor([TEST], '500049')
    useDiagnosticsDraft.setState({ labId: 'KDC-LB-NEAR', method: 'Lab Visit' })
    const r = await render(<DiagnosticSlotScreen />)
    expect(textOf(r.root)).toContain('Nobody comes to your home for a lab visit.')
    await press(r.root, 'Switch to home collection')
    expect(useDiagnosticsDraft.getState().method).toBe('Home Collection')
  })

  it('doesn’t offer home collection where the lab doesn’t collect', async () => {
    await dx.loadLabsFor([TEST], '500049')
    useDiagnosticsDraft.setState({ labId: 'KDC-LB-FAR', method: 'Lab Visit' })
    const r = await render(<DiagnosticSlotScreen />)
    expect(textOf(r.root)).toContain('Nobody comes to your home')
    expect(textOf(r.root)).not.toContain('Switch to home collection')
  })
})
