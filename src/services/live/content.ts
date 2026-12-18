/** Banners and articles an admin publishes (GET /public/banners, /public/articles). */
import type { Article, ArticleSummary, Banner, ContentService } from '../content'
import { api, qs } from './http'

export const liveContentService: ContentService = {
  banners: async (placement) => (await api.pub<Banner[] | null>(`public/banners${qs({ placement })}`)) ?? [],
  bannerClicked: async (id) => {
    await api.post(`public/banners/${encodeURIComponent(id)}/click`)
  },
  articles: async () => (await api.pub<{ rows: ArticleSummary[] } | null>(`public/articles${qs({ limit: 10 })}`))?.rows ?? [],
  article: (slug) => api.pub<Article>(`public/articles/${encodeURIComponent(slug)}`),
}
