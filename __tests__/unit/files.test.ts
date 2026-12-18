/**
 * Live file opening (lab report PDFs, invoices, documents): the download carries the session's
 * bearer token and refreshes it once on a 401; images open in the in-app viewer, PDFs go to the
 * iOS share sheet, and on Android to the browser through a short-lived link.
 */
jest.doMock('../../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'http://api.test/api/v1', timeoutMs: 2000 },
  LIVE: true,
}))
jest.doMock('../../src/store/secure', () => ({
  loadRefreshToken: jest.fn(async () => 'refresh-1'),
  saveRefreshToken: jest.fn(async () => undefined),
  clearRefreshToken: jest.fn(async () => undefined),
}))

import { Linking, Share } from 'react-native'

const http = require('../../src/services/live/http') as typeof import('../../src/services/live/http')
const files = require('../../src/flows/files') as typeof import('../../src/flows/files')
const { useSession } = require('../../src/store/session') as typeof import('../../src/store/session')

const blob = { size: 3, type: 'application/pdf' }
const fileResponse = (type: string, disposition: string | null) => ({
  status: 200,
  headers: { get: (h: string) => (h === 'content-type' ? type : h === 'content-disposition' ? disposition : null) },
  blob: async () => ({ ...blob, type }),
  json: async () => null,
})
const jsonResponse = (status: number, body: unknown) => ({ status, headers: { get: () => 'application/json' }, json: async () => body, blob: async () => blob })

class FakeReader {
  result: string | null = null
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  readAsDataURL(b: { type: string }) {
    this.result = `data:${b.type};base64,AAA`
    this.onload?.()
  }
}

const fetchMock = jest.fn()
beforeAll(() => {
  ;(global as unknown as { fetch: unknown }).fetch = fetchMock
  ;(global as unknown as { FileReader: unknown }).FileReader = FakeReader
})
beforeEach(() => {
  fetchMock.mockReset()
  useSession.setState({ token: 'access-1' })
  files.closeFileViewer()
})

it('names the file from Content-Disposition', () => {
  expect(http.dispositionName(`inline; filename*=UTF-8''CBC%20report.pdf`)).toBe('CBC report.pdf')
  expect(http.dispositionName('attachment; filename="INV-7.pdf"')).toBe('INV-7.pdf')
  expect(http.dispositionName(null)).toBeNull()
})

it('downloads with the bearer token, refreshing it once on a 401', async () => {
  fetchMock
    .mockResolvedValueOnce(jsonResponse(401, { code: 401, message: 'Unauthorized' }))
    .mockResolvedValueOnce(jsonResponse(200, { code: 200, data: { accessToken: 'access-2', refreshToken: 'refresh-2' } }))
    .mockResolvedValueOnce(fileResponse('application/pdf', 'attachment; filename="INV-7.pdf"'))
  const f = await http.download(files.filePaths.invoice('INV-7'), 'fallback.pdf')
  expect(f).toEqual({ name: 'INV-7.pdf', mime: 'application/pdf', sizeBytes: 3, dataUri: 'data:application/pdf;base64,AAA' })
  expect(fetchMock.mock.calls[0][0]).toBe('http://api.test/api/v1/patient/invoices/INV-7/pdf')
  expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer access-1')
  expect(fetchMock.mock.calls[1][0]).toBe('http://api.test/api/v1/auth/refresh')
  expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe('Bearer access-2')
})

it('carries the server’s message when the file isn’t there', async () => {
  fetchMock.mockResolvedValueOnce(jsonResponse(404, { code: 404, message: 'File not found' }))
  await expect(http.download(files.filePaths.labReport('KDC-LR-1', 9))).rejects.toMatchObject({ code: 'not_found', message: 'File not found' })
})

it('opens images in the viewer, PDFs in the iOS share sheet', async () => {
  const image = { name: 'scan.jpg', mime: 'image/jpeg', sizeBytes: 3, dataUri: 'data:image/jpeg;base64,AAA' }
  const pdf = { name: 'r.pdf', mime: 'application/pdf', sizeBytes: 3, dataUri: 'data:application/pdf;base64,AAA' }
  expect(await files.present(image, 'files/1/content', 'android')).toBe('viewer')
  expect(files.useFileViewer.getState().file).toEqual(image)
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never)
  expect(await files.present(pdf, 'files/2/content', 'ios')).toBe('shared')
  expect(share).toHaveBeenCalledWith({ url: pdf.dataUri, title: 'r.pdf' })
})

it('Android: a PDF opens in the browser from a short-lived link; a server without the link route is explained', async () => {
  const pdf = { name: 'INV-7.pdf', mime: 'application/pdf', sizeBytes: 3, dataUri: 'data:application/pdf;base64,AAA' }
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined)
  fetchMock.mockResolvedValueOnce(jsonResponse(201, { code: 201, data: { path: 'public/files/download?token=t1', expiresAt: '' } }))
  expect(await files.present(pdf, files.filePaths.invoice('INV-7'), 'android')).toBe('browser')
  expect(fetchMock.mock.calls[0][0]).toBe('http://api.test/api/v1/patient/download-links')
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ path: 'patient/invoices/INV-7/pdf' })
  expect(open).toHaveBeenCalledWith('http://api.test/api/v1/public/files/download?token=t1')

  fetchMock.mockResolvedValueOnce(jsonResponse(404, { code: 404, message: 'Cannot POST /api/v1/patient/download-links' }))
  await expect(files.present(pdf, files.filePaths.invoice('INV-7'), 'android')).rejects.toMatchObject({ code: 'unsupported', message: files.ANDROID_PDF })
  expect(open).toHaveBeenCalledTimes(1)
})

it('opens one file at a time', async () => {
  let resolve: (v: unknown) => void = () => undefined
  fetchMock.mockReturnValueOnce(new Promise((r) => (resolve = r)))
  const first = files.openFile(files.filePaths.file(5), 'a.jpg')
  expect(await files.openFile(files.filePaths.file(6), 'b.jpg')).toBe('busy')
  resolve(fileResponse('image/png', null))
  expect(await first).toBe('viewer')
  expect(files.useFileViewer.getState()).toMatchObject({ opening: null, file: { name: 'a.jpg', mime: 'image/png' } })
})
