/** The guardian's ID check: sending an ID from Settings or the family list, and the server's refusal in the member form. */
/* eslint-disable @typescript-eslint/no-require-imports */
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
jest.doMock('@react-navigation/native', () => ({ useNavigation: () => ({ setOptions: jest.fn() }), useIsFocused: () => true }))
const api = { get: jest.fn(), post: jest.fn(), patch: jest.fn() }
const upload = jest.fn()
jest.doMock('../../src/services/live/http', () => ({ ...jest.requireActual('../../src/services/live/http'), api, upload }))
jest.doMock('../../src/store/toast', () => ({ ...jest.requireActual('../../src/store/toast'), showToast: jest.fn() }))

const { cleanup, nav, press, pressable, render, resetNav, textOf } = require('../../test-utils/harness') as typeof import('../../test-utils/harness')
const { IdentityCheckSheet } = require('../../src/components/forms/PrivacySheets') as typeof import('../../src/components/forms/PrivacySheets')
const { AddFamilyScreen, FamilyScreen } = require('../../src/screens/records') as typeof import('../../src/screens/records')
const { ServiceError } = require('../../src/services/errors') as typeof import('../../src/services/errors')
const { services } = require('../../src/services') as typeof import('../../src/services')
const { useFamily } = require('../../src/store/family') as typeof import('../../src/store/family')

const check = (over: object) => ({ status: 'none', document: null, rejectReason: null, submittedAt: null, reviewedAt: null, required: false, needed: true, ...over })
const file = { name: 'pan.jpg', size: '300 KB', kind: 'image' as const, uri: 'file://pan.jpg' }

afterEach(cleanup)
beforeEach(() => {
  resetNav()
  ;[api.get, api.post, api.patch, upload].forEach((f) => f.mockReset())
})

it('uploads the chosen photo and sends it with the document type', async () => {
  api.get.mockResolvedValue(check({}))
  upload.mockResolvedValue({ id: 77 })
  api.post.mockResolvedValue(check({ status: 'pending' }))
  jest.spyOn(services.documents, 'pickFromGallery').mockResolvedValue({ status: 'picked', file })
  const { root } = await render(<IdentityCheckSheet onClose={jest.fn()} />)
  expect(textOf(root)).toContain('You have not sent an ID yet.')
  await press(root, 'PAN card')
  expect(pressable(root, 'Send for checking').props.disabled).toBe(true)
  await press(root, 'From gallery')
  expect(textOf(root)).toContain('pan.jpg')
  await press(root, 'Send for checking')
  expect(upload).toHaveBeenCalledWith('identity_document', file)
  expect(api.post).toHaveBeenCalledWith('patient/me/identity-check', { document: 'pan', fileId: 77 })
  expect(textOf(root)).toContain('Your ID is being checked')
})

it('shows why an ID was rejected and lets the patient send another', async () => {
  api.get.mockResolvedValue(check({ status: 'rejected', rejectReason: 'The photo is blurred' }))
  const { root } = await render(<IdentityCheckSheet onClose={jest.fn()} />)
  expect(textOf(root)).toContain('The photo is blurred')
  expect(textOf(root)).toContain('Send for checking')
})

it.each([
  ['pending', 'Your ID is being checked'],
  ['approved', 'Your ID is verified'],
])('shows no form when %s', async (status, title) => {
  api.get.mockResolvedValue(check({ status }))
  const { root } = await render(<IdentityCheckSheet onClose={jest.fn()} />)
  expect(textOf(root)).toContain(title)
  expect(textOf(root)).not.toContain('PAN card')
  expect(textOf(root)).not.toContain('Send for checking')
})

it('offers the check on the family list only while an ID is needed and not being checked', async () => {
  api.get.mockResolvedValue(check({}))
  let { root } = await render(<FamilyScreen />)
  await press(root, 'Send your ID')
  expect(textOf(root)).toContain('Passport')
  api.get.mockResolvedValue(check({ status: 'pending' }))
  root = (await render(<FamilyScreen />)).root
  expect(textOf(root)).not.toContain('Send your ID')
})

it('shows the server’s guardian refusal in the member form', async () => {
  const refusal = 'Verify your ID first (Settings, Privacy), so we know an adult is consenting.'
  const year = new Date().getFullYear() - 5
  useFamily.setState({ members: [{ id: '2', name: 'Ravi Rao', relation: 'Son', age: 5, dob: `14 Mar ${year}`, gender: 'Male', blood: 'O+', records: 0 }] })
  nav.params = { id: '2' }
  api.patch.mockRejectedValue(new ServiceError('invalid', refusal, 'guardianConsent'))
  const { root } = await render(<AddFamilyScreen />)
  await press(root, 'legal guardian and I consent')
  await press(root, 'Save changes')
  expect(api.patch).toHaveBeenCalled()
  expect(textOf(root)).toContain(refusal)
  expect(nav.navigate).not.toHaveBeenCalled()
})
