import { normalizePhone } from '../src/auth/phone';

test.each(['069 123 456', '373 69123456', '+37369123456', '0 (69) 123-456'])(
  '%s → +37369123456',
  (raw) => expect(normalizePhone(raw, 'MD')).toBe('+37369123456'),
);

test.each(['', 'abc', '12', '+373'])('"%s" → null', (raw) =>
  expect(normalizePhone(raw, 'MD')).toBeNull(),
);

test('a valid number of another country keeps its own prefix', () => {
  expect(normalizePhone('+40721234567', 'MD')).toBe('+40721234567');
});
