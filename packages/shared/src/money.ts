import type { Locale } from './reward-text';

/** Whole bani as "1 000 MDL" or "436,50 MDL": the same in every language, since it is Moldovan money. */
export function formatMdl(minor: number, _locale: Locale): string {
  const negative = minor < 0;
  const abs = Math.abs(minor);
  const lei = Math.floor(abs / 100);
  const bani = abs % 100;
  const grouped = String(lei).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const decimals = bani === 0 ? '' : `,${String(bani).padStart(2, '0')}`;
  return `${negative ? '-' : ''}${grouped}${decimals} MDL`;
}

/** A typed bill ("450", "450,5", "450.50") in bani; null when empty, zero, malformed or finer than a ban. */
export function parseBillInput(text: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  const minor = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return minor > 0 && Number.isSafeInteger(minor) ? minor : null;
}
