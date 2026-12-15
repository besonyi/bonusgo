// The member code: the six digits a customer can say when the QR will not scan.
import type { MeResponse } from '@bonusgo/shared';
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Alert, type AlertButton } from 'react-native';
import { api } from '@/api/client';
import { setToken } from '@/api/credentials';
import { i18n, setLanguage } from '@/i18n';
import ro from '@/i18n/ro.json';
import ru from '@/i18n/ru.json';
import * as RootLayout from '../app/_layout';
import * as AuthLayout from '../app/(auth)/_layout';
import CodeScreen from '../app/(auth)/code';
import NameScreen from '../app/(auth)/name';
import PhoneScreen from '../app/(auth)/phone';
import TabsLayout from '../app/(tabs)/_layout';
import MyCards from '../app/(tabs)/index';
import ProfileScreen from '../app/(tabs)/profile';
import QrScreen from '../app/qr';

jest.mock('@/api/client', () => ({ ...jest.requireActual('@/api/client'), api: jest.fn() }));
const apiMock = jest.mocked(api);

const me = (memberCode = '482177', qr = 'bg1:first-code'): MeResponse => ({
  user: { id: 'u1', phone: '+37369123456', firstName: 'Ion', birthday: null, locale: 'ro', qr, memberCode },
  memberships: [],
  isPlatformAdmin: false,
});

function mockApi(routes: Record<string, unknown>) {
  apiMock.mockImplementation(async (path) => {
    if (!(path in routes)) throw new Error(`unexpected call ${path}`);
    const answer = routes[path];
    return typeof answer === 'function' ? (answer as () => unknown)() : answer;
  });
}

async function renderApp(initialUrl: string) {
  await setToken('tok');
  return renderRouter(
    {
      _layout: RootLayout,
      '(auth)/_layout': AuthLayout,
      '(auth)/phone': PhoneScreen,
      '(auth)/code': CodeScreen,
      '(auth)/name': NameScreen,
      '(tabs)/_layout': TabsLayout,
      '(tabs)/index': MyCards,
      '(tabs)/profile': ProfileScreen,
      qr: QrScreen,
    },
    { initialUrl },
  );
}

beforeEach(() => {
  apiMock.mockReset();
});

afterEach(async () => {
  await i18n.changeLanguage('ro');
});

test('the member code shows as 482-177 under the QR', async () => {
  mockApi({ '/me': me(), '/me/shop-cards': [] });
  await renderApp('/qr');

  expect(await screen.findByTestId('full-qr')).toBeOnTheScreen();
  expect(screen.getByText(ro.qr.sayCode)).toBeOnTheScreen();
  const code = screen.getByText('482-177');
  expect(code).toBeOnTheScreen();
  // Read digit by digit, so a screen reader does not say "four hundred eighty-two".
  expect(screen.getByLabelText(`${ro.qr.sayCode}: 4 8 2 1 7 7`)).toBeOnTheScreen();
});

test('the member code is said in Russian too', async () => {
  await setLanguage('ru');
  mockApi({ '/me': me(), '/me/shop-cards': [] });
  await renderApp('/qr');

  expect(await screen.findByText(ru.qr.sayCode)).toBeOnTheScreen();
  expect(screen.getByText('482-177')).toBeOnTheScreen();
});

test('the member card shows the code under the name', async () => {
  mockApi({ '/me': me(), '/me/shop-cards': [] });
  await renderApp('/');

  expect(await screen.findByText('Ion')).toBeOnTheScreen();
  expect(screen.getByText('482-177')).toBeOnTheScreen();
  expect(screen.getByLabelText(`${ro.cards.memberCodeLabel}: 4 8 2 1 7 7`)).toBeOnTheScreen();
});

test('a new QR code brings its new member code at once', async () => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  let profileUp = true;
  mockApi({
    '/me': () => {
      if (!profileUp) throw new Error('offline');
      return me('482177');
    },
    '/me/shop-cards': [],
    '/me/qr/regenerate': () => {
      profileUp = false; // the new code must come from the regenerate answer itself
      return { qr: 'bg1:second-code', memberCode: '730915' };
    },
  });
  await renderApp('/profile');

  await fireEvent.press(await screen.findByRole('button', { name: ro.profile.newQr }));
  const buttons = jest.mocked(Alert.alert).mock.lastCall?.[2] as AlertButton[];
  await act(async () => buttons.find((b) => b.style === 'destructive')?.onPress?.());
  expect(await screen.findByText(ro.profile.newQrDone)).toBeOnTheScreen();

  await act(async () => router.navigate('/qr'));
  expect(await screen.findByText('730-915')).toBeOnTheScreen();
  expect(screen.queryByText('482-177')).toBeNull();
  jest.mocked(Alert.alert).mockRestore();
});

test('no code yet (an old profile) shows no code line', async () => {
  mockApi({ '/me': me(''), '/me/shop-cards': [] });
  await renderApp('/qr');

  expect(await screen.findByTestId('full-qr')).toBeOnTheScreen();
  expect(screen.queryByText(ro.qr.sayCode)).toBeNull();
});

test('offline, the saved code is still shown with the offline notice', async () => {
  const { ApiError } = jest.requireActual<typeof import('@/api/client')>('@/api/client');
  mockApi({
    '/me': me(),
    '/me/shop-cards': () => {
      throw new ApiError('network');
    },
  });
  await renderApp('/');
  expect(await screen.findByText(ro.errors.network)).toBeOnTheScreen();

  await act(async () => router.navigate('/qr'));

  expect(await screen.findByTestId('full-qr')).toBeOnTheScreen();
  expect(screen.getByText('482-177')).toBeOnTheScreen();
  expect(screen.getByText(ro.qr.offline)).toBeOnTheScreen();
  expect(screen.getByText(ro.qr.offlineHint)).toBeOnTheScreen();
});

test('online, there is no offline notice', async () => {
  mockApi({ '/me': me(), '/me/shop-cards': [] });
  await renderApp('/qr');

  expect(await screen.findByTestId('full-qr')).toBeOnTheScreen();
  expect(screen.queryByText(ro.qr.offline)).toBeNull();
  expect(screen.getByText(ro.qr.hint)).toBeOnTheScreen();
});
