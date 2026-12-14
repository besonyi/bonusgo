import { formatQr, parseQr } from './qr';
const token = 'A'.repeat(43);
test('round trip', () => expect(parseQr(formatQr(token))).toBe(token));
test.each(['', 'https://example.com', token, 'bg1:short', 'bg2:' + token, 'bg1:' + 'A'.repeat(42) + '!'])(
  'rejects %s', (text) => expect(parseQr(text)).toBeNull());
test('trims whitespace', () => expect(parseQr(' bg1:' + token + '\n')).toBe(token));
