import type { LOCALES } from './constants';

export type Locale = (typeof LOCALES)[number];

/** The reward name to show in `locale`; English falls back to Romanian while the owner has not written one. */
export function rewardText(
  program: { rewardTextRo: string; rewardTextRu: string; rewardTextEn?: string | null },
  locale: Locale,
): string {
  if (locale === 'ru') return program.rewardTextRu;
  if (locale === 'en') return program.rewardTextEn?.trim() || program.rewardTextRo;
  return program.rewardTextRo;
}
