import { LOCALES } from '@bonusgo/shared';
import { getLocales } from 'expo-localization';
import * as SecureStore from 'expo-secure-store';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { api, type ClientErrorCode } from '@/api/client';
import { getToken } from '@/api/credentials';
import ro from './ro.json';
import ru from './ru.json';

export type Locale = (typeof LOCALES)[number];

const LOCALE_KEY = 'bonusgo.locale';

void i18n.use(initReactI18next).init({
  resources: { ro: { translation: ro }, ru: { translation: ru } },
  lng: 'ro',
  fallbackLng: 'ro',
  supportedLngs: [...LOCALES],
  interpolation: { escapeValue: false },
  returnNull: false,
  initAsync: false,
});

function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/** Stored choice first; on first launch Russian devices get ru, everyone else ro. */
export async function initLanguage(): Promise<Locale> {
  const stored = await SecureStore.getItemAsync(LOCALE_KEY);
  const locale: Locale = isLocale(stored) ? stored : getLocales()[0]?.languageCode === 'ru' ? 'ru' : 'ro';
  await i18n.changeLanguage(locale);
  return locale;
}

export async function hasChosenLanguage(): Promise<boolean> {
  return isLocale(await SecureStore.getItemAsync(LOCALE_KEY));
}

/** Changes the language now, remembers it on this device, and saves it to the profile when signed in. */
export async function setLanguage(locale: Locale): Promise<void> {
  await i18n.changeLanguage(locale);
  await SecureStore.setItemAsync(LOCALE_KEY, locale);
  if (await getToken()) await api('/me', { method: 'PATCH', body: { locale } });
}

export function errorMessage(code: ClientErrorCode): string {
  const key = `errors.${code}`;
  return i18n.exists(key) ? i18n.t(key) : i18n.t('errors.generic');
}

export { i18n };
