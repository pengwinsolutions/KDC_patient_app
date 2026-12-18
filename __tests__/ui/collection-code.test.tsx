import React from 'react'
import { cleanup, render, resetNav, textOf, nav } from '../../test-utils/harness'

jest.doMock('../../src/services/config', () => ({
  ...jest.requireActual('../../src/services/config'),
  LIVE: true,
}))
jest.mock('../../src/navigation/navigation', () => ({
  ...jest.requireActual('../../src/navigation/navigation'),
  useNav: () => require('../../test-utils/harness').nav,
}))

const { DiagnosticTrackingScreen } = require('../../src/screens/diagnostics') as typeof import('../../src/screens/diagnostics')
const { useOrders } = require('../../src/store/orders') as typeof import('../../src/store/orders')
const { diagnosticOrders } = require('../../src/mock-data/mock') as typeof import('../../src/mock-data/mock')

afterEach(cleanup)
beforeEach(() => resetNav())

const show = async (patch: Record<string, unknown>) => {
  const order = { ...diagnosticOrders[0], ...patch }
  useOrders.setState({ diagnostics: [order] as never })
  nav.params = { id: order.id }
  return textOf((await render(<DiagnosticTrackingScreen />)).root)
}

it('shows the collection code in large digits with when to share it, until collection', async () => {
  const text = await show({ collectionCode: '4821', fixedStage: 1, statusLabel: 'Technician on the way' })
  expect(text).toContain('Collection code')
  expect(text).toContain('Technician on the way')
  expect(text).toMatch(/4\s*8\s*2\s*1/)
  expect(text).toContain('Tell this code to the technician when they arrive.')
  expect(text).toContain('KDC+ never asks for it by phone or message.')
})

it('says the code is locked instead of showing it', async () => {
  const text = await show({ collectionCode: '4821', codeLocked: true, fixedStage: 1 })
  expect(text).toContain('Collection code locked')
  expect(text).not.toContain('Tell this code to the technician')
})

it('hides the code once the report stage is reached', async () => {
  const text = await show({ collectionCode: '4821', fixedStage: 4 })
  expect(text).not.toContain('Tell this code to the technician')
})

it('after collection: collected step done with who, next step current, no fasting warning, header says collected', async () => {
  const text = await show({ fixedStage: 2, statusLabel: 'Sample collected', technician: { ...diagnosticOrders[0].technician, name: 'Test Agent' }, stageTimes: ['30 Nov, 1:36 PM', '30 Nov, 1:36 PM', '30 Nov, 1:43 PM'] })
  expect(text).toContain('Sample collected')
  expect(text).toContain('Collected by Test Agent')
  expect(text).toContain('Your sample is on its way to the lab for analysis')
  expect(text).toContain('we’ll tell you when your report is ready')
  expect(text).not.toContain('12 hours')
  expect(text).not.toContain('Scheduled for')
  expect(text).not.toContain('Fasting required')
})
