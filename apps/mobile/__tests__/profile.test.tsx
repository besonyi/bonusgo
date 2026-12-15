// Profile: who you are, the settings that exist today, and the way out.
import type { MeResponse } from '@bonusgo/shared';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Alert, Linking } from 'react-native';
import { api } from '@/api/client';
import { setToken } from '@/api/credentials';
import { i18n } from '@/i18n';
import ro from '@/i18n/ro.json';
import ru from '@/i18n/ru.json';
import * as RootLayout from '../app/_layout';
import * as AuthLayout from '../app/(auth)/_layout';
import PhoneScreen from '../app/(auth)/phone';
import TabsLayout from '../app/(tabs)/_layout';
import MyCards from '../app/(tabs)/index';
import ProfileScreen from '../app/(tabs)/profile';
import RewardsScreen from '../app/(tabs)/rewards';
import QrScreen from '../app/qr';

jest.mock('@/api/client', () => ({ ...jest.requireActual('@/api/client'), api: jest.fn() }));
const apiMock = jest.mocked(api);

const me = (): MeResponse => ({
  user: { id: 'u1', phone: '+37369123456', firstName: 'Ion', birthday: null, locale: 'ro', qr: 'bg1:code', memberCode: '482177' },
  memberships: [],
  isPlatformAdmin: false,
});

let paths: string[] = [];
function mockApi() {
  paths = [];
  apiMock.mockImplementation(async (path, init) => {
    paths.push(`${init?.method ?? 'GET'} ${path}`);
    if (path === '/me' && init?.method === 'PATCH') return { ...me(), user: { ...me().user, ...(init.body as object) } };
    if (path === '/me') return me();
    if (path === '/me/shop-cards') return [];
    if (path === '/auth/logout') return undefined;
    throw new Error(`unexpected call ${path}`);
  });
}

async function renderProfile() {
  await setToken('tok');
  await renderRouter(
    {
      _layout: RootLayout,
      '(auth)/_layout': AuthLayout,
      '(auth)/phone': PhoneScreen,
      '(tabs)/_layout': TabsLayout,
      '(tabs)/index': MyCards,
      '(tabs)/rewards': RewardsScreen,
      '(tabs)/profile': ProfileScreen,
      qr: QrScreen,
    },
    { initialUrl: '/profile' },
  );
  await screen.findByRole('header', { name: ro.profile.title });
}

beforeEach(() => {
  apiMock.mockReset();
  process.env.EXPO_PUBLIC_TERMS_URL = 'https://example.test/terms';
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

afterEach(async () => {
  delete process.env.EXPO_PUBLIC_TERMS_URL;
  jest.mocked(Alert.alert).mockRestore();
  await i18n.changeLanguage('ro');
});

test('profile lists language and terms, and sign out asks to confirm', async () => {
  mockApi();
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await renderProfile();

  // The identity card: initial, name and phone.
  expect(screen.getByText('Ion')).toBeOnTheScreen();
  expect(screen.getByText('+37369123456')).toBeOnTheScreen();
  // Only rows whose feature exists today.
  expect(screen.getByRole('button', { name: `${ro.language.label}, ${ro.language.roName}` })).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: ro.profile.terms }));
  expect(openURL).toHaveBeenCalledWith('https://example.test/terms');
  expect(screen.getByRole('button', { name: ro.profile.newQr })).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole('button', { name: ro.profile.logout }));
  expect(Alert.alert).toHaveBeenCalledTimes(1);
  const [title, , buttons] = jest.mocked(Alert.alert).mock.calls[0];
  expect(title).toBe(ro.profile.logoutConfirmTitle);
  expect(paths).not.toContain('POST /auth/logout');
  await act(async () => buttons?.find((b) => b.style === 'destructive')?.onPress?.());
  expect(await screen.findByLabelText(ro.phone.label)).toBeOnTheScreen();
  expect(paths).toContain('POST /auth/logout');
  openURL.mockRestore();
});

test('the language row opens the choice, and choosing changes the language and the row', async () => {
  mockApi();
  await renderProfile();

  await fireEvent.press(screen.getByRole('button', { name: `${ro.language.label}, ${ro.language.roName}` }));
  expect(await screen.findByRole('radio', { name: ro.language.roName })).toBeChecked();
  await fireEvent.press(screen.getByRole('radio', { name: ro.language.ruName }));

  expect(await screen.findByRole('button', { name: `${ru.language.label}, ${ru.language.ruName}` })).toBeOnTheScreen();
  expect(screen.queryByRole('radio', { name: ro.language.roName })).toBeNull();
});

test('without a terms address there is no terms row', async () => {
  delete process.env.EXPO_PUBLIC_TERMS_URL;
  mockApi();
  await renderProfile();

  expect(screen.queryByRole('button', { name: ro.profile.terms })).toBeNull();
  expect(screen.getByRole('button', { name: `${ro.language.label}, ${ro.language.roName}` })).toBeOnTheScreen();
});
