import type { Locale } from '@bonusgo/shared';

/** Intl tags for the app's languages: Moldovan Romanian and Russian dates read as in Moldova. */
const TAGS: Record<Locale, string> = { ro: 'ro-MD', ru: 'ru-MD', en: 'en-GB' };

/** Joins a date or an amount with no-break spaces, so "14 dec. 2027" or "160 MDL" never splits across lines. */
export const keepTogether = (text: string) => text.replace(/ /g, '\u00A0');

/** "14 dec. 2027" (ro), "14 дек. 2027 г." (ru), "14 Dec 2027" (en): the day a discount ends, in UTC as ruling 5 counts it. */
export function formatDay(iso: string, locale: Locale): string {
  return keepTogether(new Intl.DateTimeFormat(TAGS[locale], { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso)));
}

/** "2 decembrie", with the year only when it is not this year: when a reward was received, on the phone's clock. */
export function formatReceived(iso: string, locale: Locale, now: Date): string {
  const date = new Date(iso);
  const sameYear = date.getFullYear() === now.getFullYear();
  return keepTogether(new Intl.DateTimeFormat(TAGS[locale], { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) }).format(date));
}
