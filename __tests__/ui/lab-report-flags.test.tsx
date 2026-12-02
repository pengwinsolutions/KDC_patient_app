/**
 * Live lab report: a critical value is shown in the strongest tone with a warning on the report,
 * low reads as low, and a flag the app doesn't know is never shown as normal.
 * The http layer is mocked: no backend is needed.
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

const report = (results: { name: string; value: string; flag: string }[]) => ({
  code: 'KDC-LR-1',
  name: 'Complete Blood Count',
  category: 'blood',
  status: 'ready',
  lab: 'Vijaya Diagnostics',
  memberId: null,
  collectedAt: null,
  reportedAt: null,
  flagged: 0,
  params: results.length,
  pages: 1,
  pathologist: null,
  summary: null,
  nabl: null,
  branch: null,
  results: results.map((r) => ({ ...r, unit: null, range: null })),
  files: [],
  reviews: [],
})
const get = jest.fn()
jest.doMock('../../src/services/live/http', () => {
  const actual = jest.requireActual('../../src/services/live/http')
  return { ...actual, api: { ...actual.api, get } }
})

const { LabReportScreen } = require('../../src/screens/diagnostics') as typeof import('../../src/screens/diagnostics')
const { clearReportDetails } = require('../../src/services/live/reports') as typeof import('../../src/services/live/reports')
const { cleanup, nav, render, resetNav, textOf } = require('../../test-utils/harness') as typeof import('../../test-utils/harness')

const BANNER = 'A result is at a critical level'
const classOf = (root: import('react-test-renderer').ReactTestInstance, text: string) =>
  root.findAll((n) => typeof n.props.className === 'string' && n.props.children === text)[0]?.props.className as string | undefined

afterEach(cleanup)
beforeEach(() => {
  resetNav()
  clearReportDetails()
  get.mockReset()
  nav.params = { id: 'KDC-LR-1' }
})

it('leads with a warning and the danger tone when a value is critical', async () => {
  get.mockResolvedValue(report([{ name: 'Potassium', value: '6.9', flag: 'critical' }, { name: 'Sodium', value: '128', flag: 'low' }, { name: 'Glucose', value: '92', flag: 'normal' }]))
  const r = await render(<LabReportScreen />)
  const text = textOf(r.root)
  expect(text).toContain(BANNER)
  expect(text).toContain('Critical')
  expect(text).toContain('Low')
  expect(classOf(r.root, 'Critical')).toContain('bg-critical-600')
  expect(classOf(r.root, 'Low')).toContain('text-critical-600')
})

it('shows no warning without a critical value, and an unknown flag isn’t "normal"', async () => {
  get.mockResolvedValue(report([{ name: 'Glucose', value: '92', flag: 'normal' }, { name: 'Ferritin', value: '410', flag: 'panic' }]))
  const r = await render(<LabReportScreen />)
  const text = textOf(r.root)
  expect(text).not.toContain(BANNER)
  expect(text).toContain('Unclassified')
  expect(classOf(r.root, 'Unclassified')).not.toContain('vital')
})
