import React from 'react'
import { TextInput } from 'react-native'
import { cleanup, flush, press, render, textOf, type } from '../../test-utils/harness'
import { AddressesScreen } from '../../src/screens/profile'
import { useAppConfig } from '../../src/store/appConfig'
import { useAddresses } from '../../src/store/addresses'

jest.mock('../../src/navigation/navigation', () => ({
  useNav: () => require('../../test-utils/harness').nav,
  devLaunch: { active: true },
  routes: { aliases: {}, tabRoots: new Set() },
  MAIN: 'main',
  resetAction: jest.fn(),
}))
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ setOptions: jest.fn() }), useIsFocused: () => true }))
jest.mock('../../src/services/live/geo', () => ({
  addressAt: jest.fn(async () => ({ line: '8-2-293, Road No. 12', area: 'Banjara Hills', city: 'Hyderabad', state: 'Telangana', pincode: '500034', lat: 17.4156, lng: 78.4347, formatted: 'Road No. 12, Banjara Hills, Hyderabad 500034' })),
  addressOfPincode: jest.fn(async () => ({ line: '', area: '', city: 'Hyderabad', state: 'Telangana', pincode: '500084', lat: 0, lng: 0, formatted: '', areas: ['Kondapur'] })),
}))

/** With Google Maps set up on the server, pinning fills the address and a typed PIN fills the city. */
describe('address auto-fill', () => {
  beforeEach(() => useAppConfig.setState({ addressAutofill: true }))
  afterEach(() => {
    useAppConfig.setState({ addressAutofill: false })
    cleanup()
  })

  it('fills street, area, city and PIN from the pin, keeping a typed flat number', async () => {
    const r = await render(<AddressesScreen />)
    await press(r.root, 'Add a new address')
    await type(r.root, 'Flat 402, Lotus Residency', 'Flat 9')
    await press(r.root, 'Use my current location')
    await flush()
    expect(textOf(r.root)).toContain('Filled from your location: Road No. 12, Banjara Hills, Hyderabad 500034')
    const values = r.root.findAllByType(TextInput).map((i) => i.props.value)
    expect(values).toEqual(expect.arrayContaining(['Flat 9', 'Banjara Hills', 'Hyderabad', '500034']))
    await type(r.root, '98490 42187', '9849042187')
    await press(r.root, 'Add address')
    expect(useAddresses.getState().items.at(-1)).toMatchObject({ line: 'Flat 9', area: 'Banjara Hills – 500034', city: 'Hyderabad' })
  })

  it('fills the city and the only area from a typed PIN code', async () => {
    const r = await render(<AddressesScreen />)
    await press(r.root, 'Add a new address')
    await type(r.root, '500034', '500084')
    await flush()
    const values = r.root.findAllByType(TextInput).map((i) => i.props.value)
    expect(values).toEqual(expect.arrayContaining(['500084', 'Hyderabad', 'Kondapur']))
  })
})
