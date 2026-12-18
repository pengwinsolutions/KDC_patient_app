import { rupee } from '../../src/domain/money'

test('rupee keeps paise to two places and whole amounts bare', () => {
  expect(rupee(99.5)).toBe('₹99.50')
  expect(rupee(123456)).toBe('₹1,23,456')
  expect(rupee(0.1 + 0.2)).toBe('₹0.30')
})
