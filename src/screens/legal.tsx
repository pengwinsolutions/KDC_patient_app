/**
 * Live: a legal page (Terms of Use, Privacy Policy, Cancellation & Refund Policy) as published
 * in Admin → Content → Pages (GET /public/pages/:slug?app=patient). Settings opens it by slug.
 */
import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Div, P } from '../components/primitives/index'
import { FileText } from '../components/primitives/icons'
import { Screen } from '../components/ui/Screen'
import { ScreenHeader } from '../components/ui/Nav'
import { Card } from '../components/ui/Display'
import { Skeleton, StateBlock } from '../components/ui/Feedback'
import { useNav } from '../navigation/navigation'
import { errorMessage } from '../services/errors'
import { atToDay } from '../services/live/map'
import { api } from '../services/live/http'

export interface LegalPage {
  slug: string
  title: string
  updated: string | null
  sections: { heading: string; body: string }[]
}

/** The patient app's legal pages, in Settings → Legal order (slugs as seeded and edited in the admin panel). */
export const LEGAL_PAGES = [
  { slug: 'terms', title: 'Terms of Service' },
  { slug: 'privacy-policy', title: 'Privacy Policy' },
  { slug: 'refund-policy', title: 'Cancellation & Refund Policy' },
] as const

export const loadLegalPage = (slug: string) => api.pub<LegalPage>(`public/pages/${encodeURIComponent(slug)}?app=patient`)

export function LegalScreen() {
  const nav = useNav()
  const slug: string = nav.params.slug ?? 'terms'
  const fallback = LEGAL_PAGES.find((p) => p.slug === slug)?.title ?? 'Legal'
  const query = useQuery({ queryKey: ['legal-page', slug], queryFn: () => loadLegalPage(slug) })
  const page = query.data
  return (
    <Screen background="bg-canvas" padBottom={false} onRefresh={() => query.refetch()}>
      <ScreenHeader title={page?.title ?? fallback} subtitle={page?.updated ? `Last updated ${atToDay(page.updated)}` : undefined} />
      <Div className="flex-1 gap-3 px-5 pb-[40px] pt-4">
        {query.isPending && <Skeleton className="h-[220px] w-full" rounded={20} />}
        {query.isError && (
          <StateBlock compact icon={<FileText className="h-[26px] w-[26px]" strokeWidth={1.9} />} title="Couldn’t load this page" body={errorMessage(query.error, 'Please try again.')} />
        )}
        {page &&
          page.sections.map((s, i) => (
            <Card key={`${i}-${s.heading}`} elevation="tile">
              {s.heading ? <P className="text-body-lg font-semibold text-ink-900">{s.heading}</P> : null}
              <P className="mt-1 text-body leading-[21px] text-ink-700">{s.body}</P>
            </Card>
          ))}
      </Div>
    </Screen>
  )
}
