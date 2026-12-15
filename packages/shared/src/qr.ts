import { QR_PREFIX } from './constants';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function formatQr(token: string): string {
  return QR_PREFIX + token;
}

export function parseQr(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith(QR_PREFIX)) return null;
  const token = trimmed.slice(QR_PREFIX.length);
  return TOKEN_PATTERN.test(token) ? token : null;
}
