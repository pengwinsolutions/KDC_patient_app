import { matchFaqs } from '../../src/services/live/assistant'

const faqs = [
  { question: 'How do I book a home blood test?', answer: 'Open Lab tests from Home, pick a test and choose a slot.' },
  { question: 'How do I track my medicine order?', answer: 'Open the Orders tab to see delivery status.' },
  { question: 'How do refunds work?', answer: 'Refunds reach your original payment method in 5–7 days.' },
]

test('ranks the FAQ that shares the most keywords first', () => {
  expect(matchFaqs('Where is my medicine order?', faqs)[0].question).toBe('How do I track my medicine order?')
  expect(matchFaqs('book blood tests at home', faqs)[0].question).toBe('How do I book a home blood test?')
})

test('returns nothing for unrelated or empty questions', () => {
  expect(matchFaqs('what is the weather', faqs)).toEqual([])
  expect(matchFaqs('how do i', faqs)).toEqual([])
})

test('built-in answers cover the suggestion chips', () => {
  const { BUILT_IN_FAQS } = require('../../src/services/live/assistant')
  for (const q of ['How do I book a home blood test?', 'Where is my medicine order?', 'How do I prepare for a fasting test?', 'How do I join my video consultation?']) {
    expect(matchFaqs(q, BUILT_IN_FAQS)[0]).toBeDefined()
  }
  expect(matchFaqs('Where is my medicine order?', BUILT_IN_FAQS)[0].question).toMatch(/medicine order/)
  expect(matchFaqs('How do I join my video consultation?', BUILT_IN_FAQS)[0].question).toMatch(/video/)
})
