import { getLocales } from 'expo-localization';
import { api } from '@/api/client';
import { setToken } from '@/api/credentials';
import { errorMessage, i18n, initLanguage, setLanguage } from './index';
import en from './en.json';
import ro from './ro.json';
import ru from './ru.json';

jest.mock('@/api/client', () => ({ ...jest.requireActual('@/api/client'), api: jest.fn() }));
const apiMock = jest.mocked(api);

function deviceLanguage(languageCode: string) {
  jest.mocked(getLocales).mockReturnValue([{ languageCode, languageTag: languageCode } as never]);
}

beforeEach(() => {
  apiMock.mockReset();
  deviceLanguage('ro');
});

test('first launch uses ru on a Russian device and ro for other languages', async () => {
  deviceLanguage('ru');
  await initLanguage();
  expect(i18n.language).toBe('ru');

  deviceLanguage('fr');
  await initLanguage();
  expect(i18n.language).toBe('ro');
});

test('first launch uses en on an English device', async () => {
  deviceLanguage('en');
  await initLanguage();
  expect(i18n.language).toBe('en');
  expect(i18n.t('common.cancel')).toBe(en.common.cancel);
});

test('a stored choice wins over the device language', async () => {
  await setLanguage('ru');
  deviceLanguage('ro');

  await initLanguage();

  expect(i18n.language).toBe('ru');
});

test('setLanguage calls PATCH /me only when signed in', async () => {
  await initLanguage();
  await setLanguage('ru');
  expect(apiMock).not.toHaveBeenCalled();

  await setToken('tok');
  await setLanguage('ro');
  expect(apiMock).toHaveBeenCalledWith('/me', { method: 'PATCH', body: { locale: 'ro' } });
  expect(i18n.language).toBe('ro');
});

test('errorMessage translates codes and falls back to generic', async () => {
  await initLanguage();
  expect(errorMessage('cooldown')).toBe(ro.errors.cooldown);
  expect(errorMessage('network')).toBe(ro.errors.network);
  expect(errorMessage('no_such_code' as never)).toBe(ro.errors.generic);

  await setLanguage('ru');
  expect(errorMessage('code_invalid')).toBe(ru.errors.code_invalid);
});

test('a new QR code is said to change the 6-digit member code too, before and after (M3)', () => {
  expect(ro.profile.newQrConfirmBody).toMatch(/codul din 6 cifre/i);
  expect(ro.profile.newQrDone).toMatch(/6 cifre/);
  expect(ru.profile.newQrConfirmBody).toMatch(/шестизначный код/i);
  expect(ru.profile.newQrDone).toMatch(/6 цифр/);
  expect(en.profile.newQrConfirmBody).toMatch(/6-digit code/);
  expect(en.profile.newQrDone).toMatch(/6-digit code/);
});
