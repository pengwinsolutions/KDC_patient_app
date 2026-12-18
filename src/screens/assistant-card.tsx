import React from 'react'
import { Btn, Div, P, Span } from '../components/primitives/index'
import { BotMessageSquare, ChevronRight, Sparkles } from '../components/primitives/icons'
import { tabBarInset } from '../components/ui/Screen'
import { Card } from '../components/ui/Display'
import { useNav } from '../navigation/navigation'

/** The way into the assistant (Home, Help). It answers from the Help FAQs until an admin switches the AI on. */
export function AssistantCard({ className = '' }: { className?: string }) {
  const nav = useNav()
  return (
    <Card elevation="tile" className={className} onClick={() => nav.navigate('assistant')}>
      <Div className="flex-row items-center gap-3.5">
        <Span className="flex-col h-[40px] w-[40px] shrink-0 items-center justify-center rounded-tile bg-brand-50">
          <Sparkles className="h-[19px] w-[19px] text-brand-600" strokeWidth={2.1} />
        </Span>
        <Div className="min-w-0 flex-1">
          <P className="text-body-lg font-semibold text-ink-900">Ask KDC+ Assistant</P>
          <P className="text-caption text-ink-500">Instant answers about bookings, orders and payments, 24 × 7</P>
        </Div>
        <ChevronRight className="h-[17px] w-[17px] shrink-0 text-ink-400" />
      </Div>
    </Card>
  )
}

/** Height of the in-screen tab bar (BottomNavBar) above its safe-area inset. */
const TAB_BAR = 72

/** The floating chatbot button on Home, bottom right, above the tab bar. */
export function AssistantFab() {
  const nav = useNav()
  // The tab bar (the navigator's or BottomNav) overlays the bottom of the screen either way.
  const bottom = TAB_BAR + tabBarInset() + 16
  return (
    <Btn
      onPress={() => nav.navigate('assistant')}
      accessibilityLabel="Ask KDC+ Assistant"
      style={{ bottom }}
      className="tap absolute right-5 z-50 h-[58px] w-[58px] items-center justify-center rounded-full bg-brand-600 shadow-sheet"
    >
      <BotMessageSquare className="h-[27px] w-[27px] text-white" strokeWidth={2} />
    </Btn>
  )
}
;(AssistantFab as any).overlay = true
