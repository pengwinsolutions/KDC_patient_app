/** Settings → Data sharing: doctors with access to anyone in the family, and stopping one. */
/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react'

const api = { get: jest.fn(), del: jest.fn() }
jest.doMock('../../src/services/live/http', () => ({ ...jest.requireActual('../../src/services/live/http'), api }))
jest.doMock('../../src/store/toast', () => ({ ...jest.requireActual('../../src/store/toast'), showToast: jest.fn() }))

const { cleanup, press, render, textOf } = require('../../test-utils/harness') as typeof import('../../test-utils/harness')
const { DataSharingSheet } = require('../../src/components/forms/PrivacySheets') as typeof import('../../src/components/forms/PrivacySheets')
const { useFamily } = require('../../src/store/family') as typeof import('../../src/store/family')

afterEach(cleanup)

it('lists active access for every family member and revokes the chosen one', async () => {
  const person = { relation: 'Self', age: 34, dob: '14 Mar 1991', gender: 'Male', blood: 'O+', records: 0 }
  useFamily.setState({ members: [{ ...person, id: '1', name: 'Asha', primary: true }, { ...person, id: '2', name: 'Ravi', relation: 'Son' }] })
  const grants: Record<string, object[]> = {
    'patient/members/1/record-access': [{ id: 10, active: false, doctor: { name: 'Dr Old' } }],
    'patient/members/2/record-access': [{ id: 20, active: true, doctor: { name: 'Dr Rao' } }],
  }
  api.get.mockImplementation(async (path: string) => ({ grants: grants[path] }))
  api.del.mockImplementation(async () => {
    grants['patient/members/2/record-access'] = []
  })
  const { root } = await render(<DataSharingSheet memberId="1" onClose={jest.fn()} />)
  expect(textOf(root)).toContain('Dr Rao')
  expect(textOf(root)).toContain('Ravi’s records')
  expect(textOf(root)).not.toContain('Dr Old')
  await press(root, 'Revoke')
  expect(api.del).toHaveBeenCalledWith('patient/record-access/20')
  expect(textOf(root)).toContain('No doctor currently has access')
})
