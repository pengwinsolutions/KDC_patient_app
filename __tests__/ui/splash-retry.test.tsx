/** Live splash: one failed launch check retries quietly; a second shows the offline screen. */
/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react'

jest.doMock('../../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'http://127.0.0.1:9/api/v1', timeoutMs: 2000 },
  LIVE: true,
}))
jest.doMock('../../src/navigation/navigation', () => ({
  useNav: () => require('../../test-utils/harness').nav,
  devLaunch: { active: false },
  routes: { aliases: {}, tabRoots: new Set() },
  MAIN: 'main',
  resetAction: jest.fn(),
}))
jest.doMock('@react-navigation/native', () => ({ useNavigation: () => ({ setOptions: jest.fn() }), useIsFocused: () => true }))
const restoreSession = jest.fn()
jest.doMock('../../src/services/live/http', () => ({ ...jest.requireActual('../../src/services/live/http'), restoreSession, restoreFailureMessage: () => 'Server busy' }))

const { cleanup, flush, render, textOf } = require('../../test-utils/harness') as typeof import('../../test-utils/harness')
const { SplashScreen } = require('../../src/screens/onboarding') as typeof import('../../src/screens/onboarding')

afterEach(cleanup)

it('retries once before showing the offline screen', async () => {
  restoreSession.mockResolvedValue('offline')
  const r = await render(<SplashScreen />)
  const wait = async (ms: number) => {
    await new Promise((done) => setTimeout(done, ms))
    await flush()
  }
  await wait(1200)
  expect(restoreSession).toHaveBeenCalledTimes(1)
  expect(textOf(r.root)).not.toContain('Can’t connect')
  await wait(2800)
  expect(restoreSession).toHaveBeenCalledTimes(2)
  expect(textOf(r.root)).toContain('Can’t connect')
  expect(textOf(r.root)).toContain('Try again')
}, 10_000)
