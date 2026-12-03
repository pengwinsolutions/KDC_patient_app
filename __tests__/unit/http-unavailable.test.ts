/**
 * The live http client when KDC+ isn't answering properly: a 5xx or an HTML page (a proxy's
 * "503 Service Unavailable") is a clear "temporarily unavailable" error, never a JSON parse
 * error; and the developer hint (address, npm run api:reverse) only shows for a local backend.
 */
export {}

jest.doMock('../../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'https://api.kdcplus.com/api/v1', timeoutMs: 2000 },
  LIVE: true,
}))

const http = require('../../src/services/live/http') as typeof import('../../src/services/live/http')
const { ServiceError } = require('../../src/services/errors') as typeof import('../../src/services/errors')
const { saveRefreshToken, clearRefreshToken } = require('../../src/store/secure') as typeof import('../../src/store/secure')
const { useSession } = require('../../src/store/session') as typeof import('../../src/store/session')

const HTML_503 = '<html><head><title>503 Service Unavailable</title></head><body><h1>Service Unavailable</h1></body></html>'

const respond = (status: number, body: string) =>
  jest.fn(async () => ({
    status,
    json: async () => JSON.parse(body),
  })) as unknown as typeof fetch

const realFetch = global.fetch
afterEach(() => {
  global.fetch = realFetch
})

async function failureOf(p: Promise<unknown>) {
  try {
    await p
  } catch (e) {
    return e
  }
  throw new Error('expected the call to fail')
}

describe('live http client: KDC+ unavailable', () => {
  it('turns a 503 HTML page into a clear "temporarily unavailable" error', async () => {
    global.fetch = respond(503, HTML_503)
    const e = await failureOf(http.api.pub('public/doctors'))
    expect(e).toBeInstanceOf(ServiceError)
    expect((e as InstanceType<typeof ServiceError>).code).toBe('unavailable')
    expect((e as Error).message).toMatch(/KDC\+ is temporarily unavailable/)
    expect((e as Error).message).not.toMatch(/JSON|Unexpected token|api\.kdcplus\.com/)
  })

  it('treats a 500 with a JSON body and a 502 with no body the same way', async () => {
    global.fetch = respond(500, '{"code":500,"message":"Internal server error"}')
    expect(((await failureOf(http.api.pub('x'))) as Error).message).toMatch(/temporarily unavailable/)
    global.fetch = respond(502, '')
    expect(((await failureOf(http.api.pub('x'))) as Error).message).toMatch(/temporarily unavailable/)
  })

  it('keeps the server’s own words on a JSON 503 (maintenance)', async () => {
    global.fetch = respond(503, '{"code":503,"message":"KDC+ is under maintenance until 6 AM."}')
    expect(((await failureOf(http.api.pub('x'))) as Error).message).toBe('KDC+ is under maintenance until 6 AM.')
  })

  it('refuses a 200 that is an HTML page rather than returning nothing', async () => {
    global.fetch = respond(200, HTML_503)
    const e = await failureOf(http.api.pub('public/doctors'))
    expect((e as InstanceType<typeof ServiceError>).code).toBe('unavailable')
    expect((e as Error).message).toMatch(/temporarily unavailable/)
  })

  it('server failures never send the patient to check their internet', async () => {
    expect(http.SERVER_DOWN).toBe('KDC+ is temporarily unavailable. Please try again in a few minutes.')
    expect(http.SERVER_DOWN).not.toMatch(/internet|connection/i)
  })
})

const networkDown = () =>
  jest.fn(async () => {
    throw new TypeError('Network request failed')
  }) as unknown as typeof fetch

describe('live http client: can’t connect', () => {
  it('a network failure against the live API says to check the connection, without the address', async () => {
    global.fetch = networkDown()
    const e = await failureOf(http.api.pub('public/doctors'))
    expect((e as InstanceType<typeof ServiceError>).code).toBe('unavailable')
    expect((e as Error).message).toBe('Can’t connect. Check your internet connection and try again.')
    expect(http.OFFLINE).toBe(http.CANT_CONNECT)
    expect(http.OFFLINE).not.toMatch(/api:reverse|https?:\/\//)
  })
})

describe('splash (restoreSession) message', () => {
  beforeEach(async () => {
    useSession.setState({ token: null })
    await saveRefreshToken('stored-refresh-token')
  })
  afterEach(() => clearRefreshToken())

  it('network failure: can’t connect', async () => {
    global.fetch = networkDown()
    expect(await http.restoreSession()).toBe('offline')
    expect(http.restoreFailureMessage()).toBe(http.CANT_CONNECT)
  })

  it('503 HTML page: KDC+ is temporarily unavailable, not the patient’s internet', async () => {
    global.fetch = respond(503, HTML_503)
    expect(await http.restoreSession()).toBe('offline')
    expect(http.restoreFailureMessage()).toBe(http.SERVER_DOWN)
  })
})

describe('offline message', () => {
  it('names the address and the developer steps only for a local backend', () => {
    for (const url of ['http://localhost:4000/api/v1', 'http://127.0.0.1:4000/api/v1', 'http://10.0.2.2:4000/api/v1']) {
      expect(http.isLocalApi(url)).toBe(true)
      expect(http.offlineMessage(url)).toContain(url)
      expect(http.offlineMessage(url)).toContain('npm run api:reverse')
    }
  })

  it('is patient-friendly for the live API and other hosts', () => {
    for (const url of ['https://api.kdcplus.com/api/v1', 'https://staging.kdcplus.com/api/v1', 'https://localhost.example.com/api/v1']) {
      expect(http.isLocalApi(url)).toBe(false)
      expect(http.offlineMessage(url)).toBe(http.CANT_CONNECT)
    }
  })
})
