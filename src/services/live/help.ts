/**
 * Help & support content from the server (GET /public/faq-topics and /public/faqs, patient
 * audience), as an admin publishes it under Content. Tapping a topic searches by that topic.
 */
import type { HelpQuestion, HelpTopic } from '../../types'
import { api, qs } from './http'

interface FaqRow {
  id: string
  question: string
  answer: string
  topic: string | null
}

export async function searchHelp(text: string): Promise<{ topics: HelpTopic[]; questions: HelpQuestion[] }> {
  const needle = text.trim().slice(0, 100)
  const topicRows = await api.pub<{ title: string; articles: number }[]>(`public/faq-topics${qs({ app: 'patient' })}`)
  const asTopic = topicRows.find((t) => t.title.toLowerCase() === needle.toLowerCase())
  const faqs = await api.pub<FaqRow[]>(`public/faqs${qs({ app: 'patient', ...(asTopic ? { topic: asTopic.title } : { q: needle }) })}`)
  const low = needle.toLowerCase()
  const topics = topicRows
    .filter((t) => !needle || asTopic || t.title.toLowerCase().includes(low))
    .filter((t) => !asTopic || t.title === asTopic.title)
    .map((t) => ({ id: t.title, title: t.title, body: `${t.articles} answer${t.articles === 1 ? '' : 's'}`, articles: t.articles }))
  return { topics: asTopic ? [] : topics, questions: faqs.map((f) => ({ id: f.id, question: f.question, answer: f.answer })) }
}
