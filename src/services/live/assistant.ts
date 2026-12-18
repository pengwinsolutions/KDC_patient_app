/** The KDC+ Assistant (/patient/assistant): an AI chat that answers app and general health questions. Nothing is stored on the server. */
import { api, qs } from './http'

export interface AssistantTurn {
  role: 'user' | 'assistant'
  text: string
}

/** Turns sent with each question (the server accepts up to 20). */
export const ASSISTANT_HISTORY = 20

export const loadAssistantStatus = () => api.get<{ available: boolean }>('patient/assistant')
export const askAssistant = (turns: AssistantTurn[]) => api.post<{ reply: string }>('patient/assistant/chat', { messages: turns.slice(-ASSISTANT_HISTORY) })

interface Faq {
  question: string
  answer: string
}

const STOP = new Set('a an and are can do does for from how i in is it me my of on or the to was what when where which who why will with you your'.split(' '))
const words = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g)?.filter((w) => w.length > 1 && !STOP.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, '')) ?? []

/** The FAQs that share the most keywords with the question (question words count double), best first. */
export function matchFaqs<T extends Faq>(question: string, faqs: T[]): T[] {
  const asked = new Set(words(question))
  if (!asked.size) return []
  const score = (f: Faq) => {
    const q = new Set(words(f.question))
    const a = new Set(words(f.answer))
    let n = 0
    asked.forEach((w) => (n += q.has(w) ? 2 : a.has(w) ? 1 : 0))
    return n
  }
  return faqs
    .map((f) => ({ f, n: score(f) }))
    .filter((x) => x.n >= 2)
    .sort((x, y) => y.n - x.n)
    .map((x) => x.f)
}

/** Built-in answers about how the app works, so the assistant helps even before an admin publishes Help articles. */
export const BUILT_IN_FAQS: Faq[] = [
  { question: 'How do I book a lab test or home blood test?', answer: 'On Home, tap “Book a lab test”, choose your test or package, then pick home sample collection or a lab visit and a time slot, and pay. Track the booking in the Orders tab.' },
  { question: 'How do I prepare for a fasting test?', answer: 'Most fasting blood tests need 8–12 hours without food; plain water is usually fine. Follow the instructions on your booking, and ask your doctor before skipping any regular medicine.' },
  { question: 'What is the collection code for home sample collection?', answer: 'When the KDC+ agent arrives, tell them the 4-digit collection code shown on your lab booking in the Orders tab. Never share it with anyone else.' },
  { question: 'Where are my lab test reports?', answer: 'Reports appear under Lab reports in the Profile tab as soon as the lab uploads them, and the booking in the Orders tab links to them.' },
  { question: 'How do I order medicines?', answer: 'On Home, tap “Order medicines”, search for your medicines or upload a prescription, then choose delivery or store pickup and pay. Prescription medicines need a valid prescription.' },
  { question: 'Where is my medicine order? How do I track delivery?', answer: 'Open the Orders tab and tap your order to see its status and delivery updates.' },
  { question: 'How do I upload a prescription?', answer: 'On Home, tap “Upload it” under “Have a prescription?” and add a clear photo of the prescription. We’ll prepare your order from it.' },
  { question: 'How do I book a doctor consultation or appointment?', answer: 'Open the Doctors tab, pick a doctor, choose video, audio or clinic visit, select a date and time slot, and pay. Your booking then appears in the Appointments tab.' },
  { question: 'How do I join my video consultation call?', answer: 'At the booked time, open the Appointments tab, tap your appointment and start the call from there. Allow camera and microphone access when asked.' },
  { question: 'How do I cancel or reschedule an appointment or booking?', answer: 'Open the booking in the Appointments or Orders tab to see the options available for it. Refunds follow the Cancellation & Refund Policy in Profile. If you can’t find what you need, tap “Talk to support”.' },
  { question: 'Where is my prescription from the doctor?', answer: 'Open the consultation in the Appointments tab, or Prescriptions in the Profile tab, to see prescriptions from your consultations.' },
  { question: 'How do refunds work? When will I get my refund money?', answer: 'Refunds follow the Cancellation & Refund Policy in the Profile tab and go back to the way you paid. If a refund hasn’t reached you, tap “Talk to support”.' },
  { question: 'What payment methods can I use to pay?', answer: 'You can pay with UPI, cards, net banking and wallets. Cash is accepted for some home collections and deliveries.' },
  { question: 'How do I add a family member?', answer: 'Open the Profile tab and go to Family members to add them. You can then book consultations, tests and medicines for them.' },
  { question: 'How do I change my address?', answer: 'Open the Profile tab and go to Saved addresses to add, edit or remove an address.' },
  { question: 'What is KDC+ Plus membership?', answer: 'KDC+ Plus gives you lower prices on consultations, medicines and lab tests. See your plan and savings from the KDC+ Plus card on Home.' },
  { question: 'How do I contact customer support or customer care?', answer: 'Tap “Talk to support” below to send our team a message, or “Call support” to phone them. Replies appear under Profile > Help & support.' },
]

const EMERGENCY = /chest pain|can'?t breathe|breathing|unconscious|faint|stroke|seizure|fits|bleeding|overdose|poison|heart attack|emergency|accident/i
const SELF_HARM = /suicid|kill myself|end my life|self.?harm|hurt myself/i

/** Answers from the Help FAQs (published ones first, then the built-in ones), used while the AI isn't switched on. */
export async function answerFromHelp(question: string): Promise<string> {
  if (SELF_HARM.test(question)) return 'I’m really sorry you’re feeling this way. Please call Tele-MANAS on 14416 (free, 24×7), or 112 if you’re in immediate danger, and reach out to someone you trust.'
  if (EMERGENCY.test(question)) return 'This may be an emergency. Call 108 for an ambulance or go to the nearest emergency department right now.'
  const published = await api.pub<Faq[]>(`public/faqs${qs({ app: 'patient' })}`).catch(() => [] as Faq[])
  const [best, ...rest] = matchFaqs(question, [...published, ...BUILT_IN_FAQS])
  if (!best) return 'I couldn’t find an answer to that. Tap “Talk to support” below and our team will help you. For health concerns, please book a consultation with a KDC+ doctor.'
  const related = rest.slice(0, 2).map((f) => `• ${f.question}`)
  return [best.answer, ...(related.length ? ['', 'Related:', ...related] : [])].join('\n')
}
