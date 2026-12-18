import React from 'react'
import { Dimensions, Keyboard, Linking, Platform } from 'react-native'
import { useQuery } from '@tanstack/react-query'
import { Btn, Div, P, Span } from '../components/primitives/index'
import { AlertTriangle, BotMessageSquare, ChevronRight, FlaskConical, MessageSquare, Package, Phone, Send, ShieldCheck, Timer, Video } from '../components/primitives/icons'
import { Screen } from '../components/ui/Screen'
import { ScreenHeader } from '../components/ui/Nav'
import { StickyBar } from '../components/ui/Button'
import { TextArea } from '../components/ui/Inputs'
import { useNav } from '../navigation/navigation'
import { LIVE } from '../services/config'
import { errorMessage } from '../services/errors'
import { answerFromHelp, askAssistant, loadAssistantStatus, type AssistantTurn } from '../services/live/assistant'
import { useAppConfig } from '../store/appConfig'
import { useProfile } from '../store/profile'
import { showToast } from '../store/toast'
import { SupportMessageSheet } from './profile'

const SUGGESTIONS = [
  { text: 'How do I book a home blood test?', Icon: FlaskConical },
  { text: 'Where is my medicine order?', Icon: Package },
  { text: 'How do I prepare for a fasting test?', Icon: Timer },
  { text: 'How do I join my video consultation?', Icon: Video },
]
const GREETING = 'Ask me about booking doctors and lab tests, your orders, payments, or general health questions. I’m not a doctor, so I can’t diagnose or prescribe.'
/** Shown while the AI is off: answers come from the Help articles. */
const HELP_GREETING = 'Ask me about booking doctors and lab tests, your orders or payments, and I’ll find the answer for you.'
/** Shown in demo builds, which have no server to ask. */
const DEMO_REPLY = 'This is a demo build, so the assistant can’t answer here. In the live app it answers questions about KDC+ and general health.'
/** The message the patient can't send (2000 characters on the server). */
const MAX_LENGTH = 2000

/** The transcript as a support message, so the team sees what was already asked. */
export const transcriptFor = (turns: AssistantTurn[]) =>
  turns
    .filter((t) => t.role === 'user')
    .map((t) => t.text)
    .join('\n')
    .slice(-1500)

/** How much of the screen the open keyboard covers (0 when closed). Edge-to-edge Android doesn't resize the window for it. */
function useKeyboardLift() {
  const [lift, setLift] = React.useState(0)
  React.useEffect(() => {
    const ios = Platform.OS === 'ios'
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setLift(Math.max(0, Dimensions.get('screen').height - e.endCoordinates.screenY)))
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setLift(0))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])
  return lift
}

export function AssistantScreen() {
  const nav = useNav()
  const supportPhone = useAppConfig((s) => s.supportPhone)
  const firstName = useProfile((s) => s.profile.name).trim().split(/\s+/)[0]
  const status = useQuery({ queryKey: ['assistant-status'], queryFn: loadAssistantStatus, enabled: LIVE })
  const [turns, setTurns] = React.useState<AssistantTurn[]>([])
  const [text, setText] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState<string | null>(null)
  const [contact, setContact] = React.useState(false)
  const scrollRef = React.useRef<any>(null)
  const lift = useKeyboardLift()
  /** AI answers once an admin switches it on; until then (or on a server without it) the Help FAQs answer. */
  const ai = status.data?.available === true

  React.useEffect(() => {
    // Only once there's a conversation, so the welcome card stays in view on open.
    if (!turns.length) return
    const t = setTimeout(() => scrollRef.current?.scrollToEnd?.({ animated: true }), 60)
    return () => clearTimeout(t)
  }, [turns.length, busy, failed, lift])

  const ask = async (question: string, history: AssistantTurn[]) => {
    const body = question.trim().slice(0, MAX_LENGTH)
    if (!body || busy) return
    const next: AssistantTurn[] = [...history, { role: 'user', text: body }]
    setTurns(next)
    setText('')
    setFailed(null)
    setBusy(true)
    try {
      const reply = !LIVE ? DEMO_REPLY : ai ? (await askAssistant(next)).reply : await answerFromHelp(body)
      setTurns([...next, { role: 'assistant', text: reply }])
    } catch (e) {
      setFailed(errorMessage(e, 'The assistant couldn’t answer just now. Please try again.'))
    } finally {
      setBusy(false)
    }
  }
  /** Asks the last question again after a failure. */
  const retry = () => {
    const last = turns[turns.length - 1]
    if (last?.role === 'user') void ask(last.text, turns.slice(0, -1))
  }
  const call = () =>
    LIVE ? void Linking.openURL(`tel:${supportPhone.replace(/[^\d+]/g, '')}`).catch(() => showToast('Call KDC+ support', 'info', supportPhone)) : showToast('Calling KDC+ support', 'info', supportPhone)
  const talk = () => (LIVE ? setContact(true) : showToast('A support agent will join shortly', 'info'))

  return (
    <Screen background="bg-canvas" padBottom={false} scrollRef={scrollRef}>
      <ScreenHeader
        title="KDC+ Assistant"
        subtitle={
          <>
            <Span className="text-vital-600">● </Span>
            {ai ? 'Online · AI help, not a doctor' : 'Online · replies instantly'}
          </>
        }
        right={
          <Btn onPress={call} accessibilityLabel="Call support" className="tap h-[38px] w-[38px] items-center justify-center rounded-full bg-brand-50">
            <Phone className="h-[17px] w-[17px] text-brand-600" strokeWidth={2.2} />
          </Btn>
        }
      />
      <Div className="flex-1 gap-3.5 px-5 pb-4 pt-4" style={lift ? { paddingBottom: 16 + lift } : undefined}>
        <Div className="relative overflow-hidden rounded-card bg-gradient-to-br from-brand-600 to-brand-800 p-5 shadow-card">
          <Span className="pointer-events-none absolute -right-10 -top-10 h-[130px] w-[130px] rounded-full bg-white/10" />
          <Span className="pointer-events-none absolute -bottom-12 -left-8 h-[100px] w-[100px] rounded-full bg-white/5" />
          <Div className="flex-row items-center gap-3.5">
            <BotAvatar size={52} light />
            <Div className="min-w-0 flex-1">
              <P className="text-title-sm text-white">{firstName ? `Hi ${firstName} 👋` : 'Hi there 👋'}</P>
              <P className="text-caption text-white/75">I’m your KDC+ Assistant</P>
            </Div>
          </Div>
          <P className="mt-3.5 text-body-sm leading-[20px] text-white/90">{ai ? GREETING : HELP_GREETING}</P>
          <Div className="mt-3.5 flex-row flex-wrap gap-2">
            {['24 × 7', 'Instant answers', 'Private'].map((t) => (
              <Span key={t} className="rounded-chip bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white">
                {t}
              </Span>
            ))}
          </Div>
        </Div>

        <Btn onPress={() => void Linking.openURL('tel:108')} accessibilityLabel="Call 108 for a medical emergency" className="tap flex-row items-center gap-2.5 rounded-chip bg-critical-50 px-3.5 py-2.5">
          <AlertTriangle className="h-[15px] w-[15px] text-critical-600" strokeWidth={2.3} />
          <P className="min-w-0 flex-1 text-left text-[12.5px] text-critical-700">
            Medical emergency? Call <Span className="font-bold">108</Span> now
          </P>
          <ChevronRight className="h-[15px] w-[15px] text-critical-600" />
        </Btn>

        {turns.length === 0 && (
          <Div className="gap-2.5">
            <P className="mt-1 text-[11px] font-bold uppercase tracking-[.08em] text-ink-400">Popular questions</P>
            {SUGGESTIONS.map(({ text: q, Icon }) => (
              <Btn key={q} onPress={() => void ask(q, [])} className="tap flex-row items-center gap-3 rounded-card bg-white p-3.5 text-left shadow-tile">
                <Span className="flex-col h-[36px] w-[36px] items-center justify-center rounded-[11px] bg-gradient-to-br from-brand-50 to-brand-100">
                  <Icon className="h-[17px] w-[17px] text-brand-700" strokeWidth={2.2} />
                </Span>
                <P className="min-w-0 flex-1 text-left text-body-sm font-semibold text-ink-900">{q}</P>
                <ChevronRight className="h-[16px] w-[16px] text-ink-300" />
              </Btn>
            ))}
          </Div>
        )}

        {turns.map((t, i) => (
          <Bubble key={i} role={t.role} text={t.text} />
        ))}
        {busy && <Typing label={ai ? 'Thinking' : 'Searching help'} />}
        {failed && (
          <Div className="ml-[38px] gap-1.5 self-start rounded-card bg-critical-50 p-3">
            <P className="text-body-sm text-critical-700">{failed}</P>
            <Btn onPress={retry} className="tap self-start">
              <Span className="text-body-sm font-semibold text-brand-600">Try again</Span>
            </Btn>
          </Div>
        )}
      </Div>

      <StickyBar lift={lift}>
        <Div className="gap-2.5">
          <Div className="flex-row gap-2">
            <Pill onPress={talk} Icon={MessageSquare} label="Talk to support" />
            <Pill onPress={call} Icon={Phone} label="Call support" />
          </Div>
          <Div className="flex-row items-end gap-2">
            <Div className="min-w-0 flex-1">
              <TextArea
                value={text}
                onChangeText={setText}
                placeholder="Type your question…"
                maxLength={MAX_LENGTH}
                className="!min-h-[48px] !rounded-[24px] !bg-canvas !px-4 !py-3 text-body"
                accessibilityLabel="Your question"
              />
            </Div>
            <Btn
              onPress={() => void ask(text, turns)}
              disabled={busy || !text.trim()}
              accessibilityLabel="Send"
              className={`tap h-[48px] w-[48px] items-center justify-center rounded-full ${busy || !text.trim() ? 'bg-ink-200' : 'bg-gradient-to-br from-brand-500 to-brand-700 shadow-tile'}`}
            >
              <Send className="h-[18px] w-[18px] text-white" strokeWidth={2.3} />
            </Btn>
          </Div>
          <Div className="flex-row items-center justify-center gap-1">
            <ShieldCheck className="h-[11px] w-[11px] text-ink-400" strokeWidth={2.2} />
            <P className="text-[10.5px] text-ink-400">{ai ? 'AI answers can be wrong. For your health, always check with a doctor.' : 'Not medical advice. For your health, always check with a doctor.'}</P>
          </Div>
        </Div>
      </StickyBar>

      {LIVE && <SupportMessageSheet visible={contact} draft={transcriptFor(turns)} onClose={() => setContact(false)} onSent={(id) => nav.navigate('support-ticket', { params: { id } })} />}
    </Screen>
  )
}

function BotAvatar({ size, light = false }: { size: number; light?: boolean }) {
  return (
    <Span
      style={{ height: size, width: size }}
      className={`flex-col shrink-0 items-center justify-center rounded-full ${light ? 'bg-white/20 ring-1 ring-white/30' : 'bg-gradient-to-br from-brand-500 to-brand-700'}`}
    >
      <BotMessageSquare style={{ height: size * 0.52, width: size * 0.52 }} className="text-white" strokeWidth={2} />
    </Span>
  )
}

function Pill({ onPress, Icon, label }: { onPress: () => void; Icon: typeof Phone; label: string }) {
  return (
    <Btn onPress={onPress} className="tap flex-1 flex-row items-center justify-center gap-1.5 rounded-chip bg-white py-2 ring-1 ring-inset ring-brand-100">
      <Icon className="h-[14px] w-[14px] text-brand-600" strokeWidth={2.3} />
      <Span className="text-[12.5px] font-semibold text-brand-700">{label}</Span>
    </Btn>
  )
}

function Typing({ label }: { label: string }) {
  return (
    <Div className="flex-row items-end gap-2" accessibilityLabel={`${label}…`}>
      <BotAvatar size={30} />
      <Div className="flex-row items-center gap-1.5 rounded-[20px] rounded-bl-[6px] bg-white px-4 py-3.5 shadow-tile">
        {[0.35, 0.6, 0.9].map((o) => (
          <Div key={o} style={{ opacity: o }} className="h-[7px] w-[7px] rounded-full bg-brand-600" />
        ))}
        <Span className="ml-1 text-caption text-ink-400">{label}…</Span>
      </Div>
    </Div>
  )
}

function Bubble({ role, text }: { role: AssistantTurn['role']; text: string }) {
  if (role === 'user')
    return (
      <Div className="max-w-[82%] self-end rounded-[20px] rounded-br-[6px] bg-gradient-to-br from-brand-500 to-brand-700 px-4 py-3 shadow-tile">
        <P className="text-body leading-[21px] text-white" selectable>
          {text}
        </P>
      </Div>
    )
  return (
    <Div className="max-w-[90%] flex-row items-end gap-2 self-start">
      <BotAvatar size={30} />
      <Div className="min-w-0 flex-shrink rounded-[20px] rounded-bl-[6px] bg-white px-4 py-3 shadow-tile">
        <P className="text-body leading-[21px] text-ink-900" selectable>
          {text}
        </P>
      </Div>
    </Div>
  )
}
