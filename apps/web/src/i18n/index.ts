import { LOCALES } from '@bonusgo/shared';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { ClientErrorCode } from '../api';
import en from './en.json';
import ro from './ro.json';
import ru from './ru.json';

export type Locale = (typeof LOCALES)[number];

const LOCALE_KEY = 'bonusgo.locale';

function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/** The stored choice first; otherwise Russian and English browsers get ru and en, everyone else ro. */
function initialLocale(): Locale {
  const stored = typeof localStorage === 'undefined' ? null : localStorage.getItem(LOCALE_KEY);
  if (isLocale(stored)) return stored;
  const browser = typeof navigator === 'undefined' ? '' : navigator.language;
  const language = browser.toLowerCase().split('-')[0];
  return language === 'ru' || language === 'en' ? language : 'ro';
}

void i18n.use(initReactI18next).init({
  resources: { ro: { translation: ro }, ru: { translation: ru }, en: { translation: en } },
  lng: initialLocale(),
  fallbackLng: 'ro',
  supportedLngs: [...LOCALES],
  interpolation: { escapeValue: false }, // React escapes; strings are always rendered as text
  returnNull: false,
  initAsync: false,
});

function syncDocument(locale: string): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = locale;
  document.title = i18n.t('header.title');
}

i18n.on('languageChanged', syncDocument);
syncDocument(i18n.language);

/** Changes the language now and remembers it in this browser. */
export async function setLanguage(locale: Locale): Promise<void> {
  localStorage.setItem(LOCALE_KEY, locale);
  await i18n.changeLanguage(locale);
}

export function currentLocale(): Locale {
  return isLocale(i18n.language) ? i18n.language : 'ro';
}

export function errorMessage(code: ClientErrorCode): string {
  const key = `errors.${code}`;
  return i18n.exists(key) ? i18n.t(key) : i18n.t('errors.generic');
}

export { i18n };
