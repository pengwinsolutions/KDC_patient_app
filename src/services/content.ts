/**
 * Banners and articles an admin publishes under Content. Demo builds show a small bundled set;
 * live builds read GET /public/banners and /public/articles (src/services/live/content.ts).
 */
import { delay } from './latency'

export type BannerPlacement = 'home_hero' | 'pharmacy_top' | 'diagnostics_top' | 'membership'

export interface Banner {
  /** The banner's code (what POST /public/banners/:code/click counts). */
  id: string
  title: string
  subtitle: string | null
  placement: BannerPlacement
  link: string
  imageUrl: string | null
}

export interface ArticleSummary {
  id: string
  slug: string
  title: string
  category: string | null
  summary: string | null
  readMinutes: number
}

export interface Article extends ArticleSummary {
  body: string
}

export interface ContentService {
  banners(placement: BannerPlacement): Promise<Banner[]>
  bannerClicked(id: string): Promise<void>
  articles(): Promise<ArticleSummary[]>
  article(slug: string): Promise<Article>
}

/** Screens a banner may open: ones that need no params and are safe for any signed-in patient. */
const BANNER_SCREENS = new Set(['home', 'doctor-search', 'pharmacy', 'medicine-search', 'diagnostics', 'test-search', 'records', 'membership', 'orders-home', 'appointments', 'family', 'help'])

/**
 * Where a banner's link goes: an allow-listed app screen (`kdcplus://membership`, `kdcpatient://s/pharmacy`),
 * a web page (https only), or nowhere. Admin-typed links never reach other schemes (tel:, intent:, file:).
 */
export function bannerTarget(link: string | null | undefined): { screen: string } | { url: string } | null {
  const l = (link ?? '').trim()
  if (/^https:\/\/[^\s]+$/i.test(l)) return { url: l }
  const screen = l.match(/^kdc(?:plus|patient):\/\/(?:s\/)?([\w-]+)\/?$/i)?.[1]?.toLowerCase()
  return screen && BANNER_SCREENS.has(screen) ? { screen } : null
}

const DEMO_ARTICLES: Article[] = [
  {
    id: 'ART-DEMO-1',
    slug: 'preparing-for-a-video-consultation',
    title: 'Preparing for a video consultation',
    category: 'Consultations',
    summary: 'A quiet room, good light and your reports at hand.',
    body: 'Find a quiet, well-lit spot and check your internet a few minutes before. Keep your recent reports and the medicines you take nearby, and note your questions so you don’t forget them.',
    readMinutes: 1,
  },
]

export const mockContentService: ContentService = {
  banners: (placement) =>
    delay(
      placement === 'home_hero'
        ? [{ id: 'BNR-DEMO-1', title: 'Save on every visit', subtitle: 'KDC+ Plus members get a discount on consultations, medicines and tests', placement, link: 'kdcplus://membership', imageUrl: null }]
        : [],
    ),
  bannerClicked: () => delay(undefined),
  articles: () => delay(DEMO_ARTICLES.map(({ body: _body, ...a }) => a)),
  article: (slug) => delay(DEMO_ARTICLES.find((a) => a.slug === slug) ?? DEMO_ARTICLES[0]),
}
