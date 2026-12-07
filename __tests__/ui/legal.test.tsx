/**
 * Settings → Legal opens the official pages on kdcplus.com. The in-app legal screen (pages published in
 * Admin → Content) is still tested here. The http layer is mocked: no backend is needed.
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
const get = jest.fn()
const pub = jest.fn()
jest.doMock('../../src/services/live/http', () => {
  const actual = jest.requireActual('../../src/services/live/http')
  return { ...actual, api: { ...actual.api, get, pub } }
})

const { LegalScreen } = require('../../src/screens/legal') as typeof import('../../src/screens/legal')
const { SettingsScreen } = require('../../src/screens/profile') as typeof import('../../src/screens/profile')
const { cleanup, nav, press, render, resetNav, textOf } = require('../../test-utils/harness') as typeof import('../../test-utils/harness')

afterEach(cleanup)
beforeEach(() => {
  resetNav()
  get.mockReset()
  pub.mockReset()
})

describe('Legal pages (live)', () => {
  it('shows the published page with its sections and date', async () => {
    nav.params = { slug: 'privacy-policy' }
    pub.mockResolvedValue({ slug: 'privacy-policy', title: 'Privacy Policy', updated: '2026-08-26T04:30:00.000Z', sections: [{ heading: 'What we collect', body: 'Your profile and health records.' }] })
    const r = await render(<LegalScreen />)
    expect(pub).toHaveBeenCalledWith('public/pages/privacy-policy?app=patient')
    const text = textOf(r.root)
    expect(text).toContain('Privacy Policy')
    expect(text).toContain('Last updated 26 Aug 2026')
    expect(text).toContain('What we collect')
    expect(text).toContain('Your profile and health records.')
  })

  it('says so when the page can’t be loaded', async () => {
    nav.params = { slug: 'terms' }
    pub.mockRejectedValue(new Error('Page not found'))
    const r = await render(<LegalScreen />)
    expect(textOf(r.root)).toContain('Couldn’t load this page')
  })

  it('Settings opens the official pages on kdcplus.com', async () => {
    const { Linking } = require('react-native')
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true)
    get.mockResolvedValue([])
    const r = await render(<SettingsScreen />)
    await press(r.root, 'Terms & Conditions')
    expect(open).toHaveBeenLastCalledWith('https://kdcplus.com/terms')
    await press(r.root, 'Privacy Policy')
    expect(open).toHaveBeenLastCalledWith('https://kdcplus.com/privacy-policy')
    await press(r.root, 'Cancellation & Refund Policy')
    expect(open).toHaveBeenLastCalledWith('https://kdcplus.com/refund-policy')
    expect(nav.navigate).not.toHaveBeenCalledWith('legal', expect.anything())
    open.mockRestore()
  })
})
