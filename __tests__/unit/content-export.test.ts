/** Admin banner links only open allow-listed screens or https pages; "Download my data" shares the server's export. */
export {}

jest.doMock('../../src/services/config', () => ({
  API_CONFIG: { useMock: false, baseUrl: 'http://127.0.0.1:9/api/v1', timeoutMs: 2000 },
  LIVE: true,
}))
const get = jest.fn()
const pub = jest.fn()
const post = jest.fn()
jest.doMock('../../src/services/live/http', () => {
  const actual = jest.requireActual('../../src/services/live/http')
  return { ...actual, api: { ...actual.api, get, pub, post } }
})

const { Share } = require('react-native') as typeof import('react-native')
const { bannerTarget } = require('../../src/services/content') as typeof import('../../src/services/content')
const { liveContentService } = require('../../src/services/live/content') as typeof import('../../src/services/live/content')
const { shareMyData } = require('../../src/flows/dataExport') as typeof import('../../src/flows/dataExport')

describe('bannerTarget', () => {
  it('opens allow-listed screens from the app schemes', () => {
    expect(bannerTarget('kdcplus://membership')).toEqual({ screen: 'membership' })
    expect(bannerTarget('kdcpatient://s/pharmacy')).toEqual({ screen: 'pharmacy' })
  })
  it('opens https pages', () => {
    expect(bannerTarget('https://kdcplus.com/offer')).toEqual({ url: 'https://kdcplus.com/offer' })
  })
  it('refuses other schemes and unknown screens', () => {
    for (const l of ['http://x.com', 'tel:123', 'intent://x', 'javascript:alert(1)', 'kdcplus://video-call', 'kdcplus://membership/../login', '', null]) {
      expect(bannerTarget(l)).toBeNull()
    }
  })
})

describe('live content', () => {
  it('reads banners for a placement and articles from a page', async () => {
    pub.mockResolvedValueOnce([]).mockResolvedValueOnce({ rows: [{ slug: 'a' }], total: 1 })
    await liveContentService.banners('home_hero')
    expect(pub).toHaveBeenCalledWith('public/banners?placement=home_hero')
    expect(await liveContentService.articles()).toEqual([{ slug: 'a' }])
  })
})

describe('shareMyData', () => {
  it('shares the server export as JSON', async () => {
    get.mockResolvedValueOnce({ exportedAt: 'now', profile: { name: 'A' } })
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never)
    await shareMyData()
    expect(get).toHaveBeenCalledWith('patient/me/export')
    expect(JSON.parse((share.mock.calls[0][0] as { message: string }).message)).toEqual({ exportedAt: 'now', profile: { name: 'A' } })
  })
})
