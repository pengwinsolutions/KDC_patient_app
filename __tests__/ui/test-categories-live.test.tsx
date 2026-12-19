import React from 'react'
import { cleanup, nav, render, resetNav, textOf } from '../../test-utils/harness'

jest.doMock('../../src/services/config', () => ({ ...jest.requireActual('../../src/services/config'), LIVE: true }))
jest.mock('../../src/services/live/diagnostics', () => ({
  ...jest.requireActual('../../src/services/live/diagnostics'),
  searchTests: jest.fn(async () => []),
}))
jest.mock('../../src/services/live/sync', () => ({ ...jest.requireActual('../../src/services/live/sync'), syncOne: jest.fn(async () => undefined) }))
jest.mock('../../src/navigation/navigation', () => ({
  ...jest.requireActual('../../src/navigation/navigation'),
  useNav: () => require('../../test-utils/harness').nav,
}))

const { DiagnosticsHomeScreen, TestSearchScreen } = require('../../src/screens/diagnostics') as typeof import('../../src/screens/diagnostics')
const { useCatalog } = require('../../src/store/catalog') as typeof import('../../src/store/catalog')

const category = (name: string, tests: number) => ({ id: name.toLowerCase(), name, tests })
const home = async () => textOf((await render(<DiagnosticsHomeScreen />)).root)

beforeEach(() => {
  resetNav()
  useCatalog.setState({ labTests: [], testCategories: [] })
})
afterEach(cleanup)

it('shows only categories that have tests', async () => {
  useCatalog.setState({ testCategories: [category('Thyroid', 2), category('Cardiac', 0)] })
  const text = await home()
  expect(text).toMatch('Thyroid')
  expect(text).not.toMatch('Cardiac')
})

it('says tests are on their way when no category has any', async () => {
  useCatalog.setState({ testCategories: [category('Thyroid', 0), category('Cardiac', 0)] })
  const text = await home()
  expect(text).toMatch('Lab tests are on their way')
  expect(text).not.toMatch('Popular categories')
})

it('does not claim there are no tests before the catalogue has loaded', async () => {
  expect(await home()).not.toMatch('on their way')
})

it('an empty category explains itself and never says "0 tests found"', async () => {
  nav.params = { q: '', category: 'Cardiac' }
  const text = textOf((await render(<TestSearchScreen />)).root)
  expect(text).toMatch('No Cardiac tests yet')
  expect(text).toMatch('See all tests')
  expect(text).not.toMatch('0 tests')
})
