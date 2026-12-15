// Kept outside app/: Expo Router treats every file under app/ as a route.
import type { MeResponse, MyCard } from '@bonusgo/shared';
import * as Brightness from 'expo-brightness';
import { useKeepAwake } from 'expo-keep-awake';
import { act, fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import { Alert, AppState, type AlertButton, type AppStateStatus } from 'react-native';
import { api, ApiError } from '@/api/client';
import { setToken } from '@/api/credentials';
import { i18n, setLanguage } from '@/i18n';
import ro from '@/i18n/ro.json';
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

const me = (qr = 'bg1:first-code', firstName: string | null = 'Ion'): MeResponse => ({
  user: { id: 'u1', phone: '+37369123456', firstName, birthday: null, locale: 'ro', qr, memberCode: '' },
  memberships: [],
  isPlatformAdmin: false,
});

function card(businessName: string, stamps: number, target: number, readyRewards: number): MyCard {
  return {
    businessId: `b-${businessName}`,
    businessName,
    category: 'cafe',
    stampName: 'cafea',
    rewardTextRo: `Recompensă la ${businessName}`,
    rewardTextRu: `Награда в ${businessName}`,
    rewardTextEn: `Reward at ${businessName}`,
    progress: { stamps, target, readyRewards },
    lastStampAt: '2026-12-14T10:00:00.000Z',
  };
}
const ready = (name: string, target: number, readyRewards = 1) => card(name, 0, target, readyRewards);
const inProgress = (name: string, stamps: number, target: number) => card(name, stamps, target, 0);

type Routes = Record<string, unknown | ((init?: { method?: string; body?: unknown }) => unknown)>;
type Call = { path: string; method: string };

/** Answers by path; a function value is called (it may throw). Every call is recorded. */
function mockApi(routes: Routes): Call[] {
  const calls: Call[] = [];
  const answers: Routes = { '/me': me(), ...routes };
  apiMock.mockImplementation(async (path, init) => {
    const method = init?.method ?? 'GET';
    calls.push({ path, method });
    if (!(path in answers)) throw new Error(`unexpected call ${method} ${path}`);
    const answer = answers[path];
    return typeof answer === 'function' ? answer(init) : answer;
  });
  return calls;
}

async function renderApp(initialUrl = '/') {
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

/** The tab bar's tabs (they carry a selected state; the QR button does not), by title. */
const tabTitles = () =>
  screen
    .getAllByRole('button')
    .filter((b) => typeof b.props.accessibilityState?.selected === 'boolean')
    .map((b) => (b.props.accessibilityLabel as string).split(',')[0]);

/** Answers the confirm dialog with the button whose style is `destructive`. */
async function confirmLastAlert() {
  const buttons = jest.mocked(Alert.alert).mock.lastCall?.[2] as AlertButton[];
  const confirm = buttons.find((b) => b.style === 'destructive');
  expect(confirm).toBeDefined();
  await act(async () => confirm?.onPress?.());
}

beforeEach(() => {
  apiMock.mockReset();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

afterEach(async () => {
  jest.mocked(Alert.alert).mockRestore();
  await i18n.changeLanguage('ro');
});

test('shows the QR and the cards, ready first', async () => {
  mockApi({ '/me/cards': [ready('Barber Y', 5), inProgress('Cafeneaua X', 6, 10)] });
  await renderApp();

  expect(await screen.findByText('Barber Y')).toBeOnTheScreen();
  expect(screen.getByText('6/10')).toBeOnTheScreen();
  expect(screen.getByText(ro.cards.rewardReady)).toBeOnTheScreen();
  expect(screen.getByTestId('my-qr').props.value).toBe(me().user.qr);
  expect(screen.getByText('Ion')).toBeOnTheScreen();
  const rows = screen.getAllByTestId('card-row').map((row) => row.props.accessibilityLabel as string);
  // "Reward ready" is said once, by the banner; the row does not repeat it.
  expect(rows).toEqual(['Barber Y, 0 din 5, Recompensă la Barber Y', 'Cafeneaua X, 6 din 10, Recompensă la Cafeneaua X']);
  expect(screen.getByLabelText(`${ro.cards.rewardReady}, Barber Y, Recompensă la Barber Y`)).toBeOnTheScreen();
});

test('reward text follows the language', async () => {
  await setLanguage('ru'); // before sign-in, so it is only stored on the device
  mockApi({ '/me/cards': [inProgress('Cafeneaua X', 6, 10)] });
  await renderApp();

  expect(await screen.findByText('Награда в Cafeneaua X')).toBeOnTheScreen();
  expect(screen.queryByText('Recompensă la Cafeneaua X')).toBeNull();
});

test('English shows the English reward text, and the Romanian one when it is empty', async () => {
  await setLanguage('en');
  mockApi({ '/me/cards': [inProgress('Cafeneaua X', 6, 10), { ...inProgress('Barber Y', 2, 5), rewardTextEn: null }] });
  await renderApp();

  expect(await screen.findByText('Reward at Cafeneaua X')).toBeOnTheScreen();
  expect(screen.getByText('Recompensă la Barber Y')).toBeOnTheScreen();
});

test('more than one ready reward shows the count', async () => {
  mockApi({ '/me/cards': [ready('Barber Y', 5, 12)] });
  await renderApp();

  expect(await screen.findByText(ro.cards.rewardsReady.replace('{{count}}', '12'))).toBeOnTheScreen();
});

test('a 20-stamp card puts its holes in two rows of ten and keeps the count', async () => {
  mockApi({ '/me/cards': [inProgress('Spălătoria Z', 19, 20)] });
  await renderApp();

  expect(await screen.findByText('19/20')).toBeOnTheScreen();
  const holeRows = screen.getAllByTestId('stamp-holes-row', { includeHiddenElements: true });
  expect(holeRows).toHaveLength(2);
  for (const row of holeRows) expect(row.children).toHaveLength(10);
});

test('empty state', async () => {
  mockApi({ '/me/cards': [] });
  await renderApp();

  expect(await screen.findByText(ro.cards.empty)).toBeOnTheScreen();
  expect(screen.getByTestId('my-qr')).toBeOnTheScreen();
});

test('a failed first load shows the reason and a retry that loads the cards', async () => {
  let fail = true;
  mockApi({
    '/me/cards': () => {
      if (fail) throw new ApiError('network');
      return [inProgress('Cafeneaua X', 6, 10)];
    },
  });
  await renderApp();

  expect(await screen.findByText(ro.errors.network)).toBeOnTheScreen();
  fail = false;
  await fireEvent.press(screen.getByRole('button', { name: ro.common.retry }));

  expect(await screen.findByText('Cafeneaua X')).toBeOnTheScreen();
});

test('a failed refresh keeps the cards on screen and shows a small notice', async () => {
  let fail = false;
  mockApi({
    '/me/cards': () => {
      if (fail) throw new ApiError('network');
      return [inProgress('Cafeneaua X', 6, 10)];
    },
  });
  await renderApp();
  expect(await screen.findByText('Cafeneaua X')).toBeOnTheScreen();

  fail = true;
  const { refreshControl } = screen.getByTestId('cards-list').props;
  await act(async () => refreshControl.props.onRefresh());

  expect(await screen.findByText(ro.cards.staleNotice)).toBeOnTheScreen();
  expect(screen.getByText('Cafeneaua X')).toBeOnTheScreen();
});

test('regenerating asks first and then shows the new code', async () => {
  let qr = 'bg1:first-code';
  const calls = mockApi({
    '/me': () => me(qr),
    '/me/cards': [],
    '/me/qr/regenerate': () => {
      qr = 'bg1:second-code';
      return { qr };
    },
  });
  await renderApp('/profile');

  await fireEvent.press(await screen.findByRole('button', { name: ro.profile.newQr }));
  expect(Alert.alert).toHaveBeenCalledWith(
    ro.profile.newQrConfirmTitle,
    ro.profile.newQrConfirmBody,
    expect.any(Array),
  );
  expect(calls.some((c) => c.path === '/me/qr/regenerate')).toBe(false);

  await confirmLastAlert();
  expect(await screen.findByText(ro.profile.newQrDone)).toBeOnTheScreen();
  expect(calls.filter((c) => c.path === '/me/qr/regenerate')).toEqual([{ path: '/me/qr/regenerate', method: 'POST' }]);

  await fireEvent.press(screen.getByRole('button', { name: new RegExp(`^${ro.tabs.cards}`) }));
  expect((await screen.findByTestId('my-qr')).props.value).toBe('bg1:second-code');
});

test('a regenerate whose answer is lost reloads the profile and says the code may have changed', async () => {
  let qr = 'bg1:first-code';
  const calls = mockApi({
    '/me': () => me(qr),
    '/me/cards': [],
    '/me/qr/regenerate': () => {
      qr = 'bg1:second-code'; // the server did regenerate; the answer never arrives
      throw new ApiError('network');
    },
  });
  await renderApp('/profile');

  await fireEvent.press(await screen.findByRole('button', { name: ro.profile.newQr }));
  const profileLoads = calls.filter((c) => c.path === '/me').length;
  await confirmLastAlert();

  expect(await screen.findByText(ro.profile.newQrMaybeChanged)).toBeOnTheScreen();
  expect(calls.filter((c) => c.path === '/me').length).toBe(profileLoads + 1);
  await fireEvent.press(screen.getByRole('button', { name: new RegExp(`^${ro.tabs.cards}`) }));
  expect((await screen.findByTestId('my-qr')).props.value).toBe('bg1:second-code');
});

test('a regenerate that is refused by the server shows the reason and keeps the code', async () => {
  mockApi({
    '/me/cards': [],
    '/me/qr/regenerate': () => {
      throw new ApiError('internal');
    },
  });
  await renderApp('/profile');

  await fireEvent.press(await screen.findByRole('button', { name: ro.profile.newQr }));
  await confirmLastAlert();

  expect(await screen.findByText(ro.errors.internal)).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: new RegExp(`^${ro.tabs.cards}`) }));
  expect((await screen.findByTestId('my-qr')).props.value).toBe('bg1:first-code');
});

test('a new code shows at once even when reloading the profile fails', async () => {
  let profileUp = true;
  mockApi({
    '/me': () => {
      if (!profileUp) throw new ApiError('network');
      return me('bg1:first-code');
    },
    '/me/cards': [],
    '/me/qr/regenerate': () => {
      profileUp = false;
      return { qr: 'bg1:second-code', memberCode: '' };
    },
  });
  await renderApp('/profile');

  await fireEvent.press(await screen.findByRole('button', { name: ro.profile.newQr }));
  await confirmLastAlert();

  expect(await screen.findByText(ro.profile.newQrDone)).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: new RegExp(`^${ro.tabs.cards}`) }));
  expect((await screen.findByTestId('my-qr')).props.value).toBe('bg1:second-code');
});

test('profile shows the name and phone; log out asks first', async () => {
  const calls = mockApi({ '/me/cards': [], '/auth/logout': undefined });
  await renderApp('/profile');

  expect(await screen.findByText('+37369123456')).toBeOnTheScreen();
  expect(screen.getByText('Ion')).toBeOnTheScreen();
  expect(screen.getByRole('radio', { name: 'RU, Русский' })).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole('button', { name: ro.profile.logout }));
  expect(calls.some((c) => c.path === '/auth/logout')).toBe(false);
  await confirmLastAlert();

  await act(async () => {});
  expect(calls).toContainEqual({ path: '/auth/logout', method: 'POST' });
});

describe('full-screen QR', () => {
  /** react-native's jest preset makes addEventListener a jest.fn returning { remove }; emit like a real emitter. */
  const addListener = jest.mocked(AppState.addEventListener);
  function emitAppState(state: AppStateStatus) {
    addListener.mock.calls.forEach(([type, listener], i) => {
      const { remove } = addListener.mock.results[i].value as { remove: jest.Mock };
      if (type === 'change' && remove.mock.calls.length === 0) listener(state);
    });
  }

  beforeEach(() => {
    jest.mocked(Brightness.getBrightnessAsync).mockResolvedValue(0.3);
    jest.mocked(Brightness.setBrightnessAsync).mockResolvedValue(undefined);
    jest.mocked(useKeepAwake).mockClear();
    addListener.mockClear(); // keeps the preset implementation
  });

  test('opens from My cards with the code, full brightness and the screen kept awake', async () => {
    mockApi({ '/me/cards': [] });
    await renderApp();

    await fireEvent.press(await screen.findByRole('button', { name: ro.cards.showQr }));

    expect(await screen.findByTestId('full-qr')).toBeOnTheScreen();
    expect(screen.getByTestId('full-qr').props.value).toBe(me().user.qr);
    expect(screen).toHavePathname('/qr');
    await act(async () => {});
    expect(Brightness.setBrightnessAsync).toHaveBeenLastCalledWith(1);
    expect(useKeepAwake).toHaveBeenCalled();
  });

  test('the round QR button in the tab bar opens the code from any tab', async () => {
    mockApi({ '/me/cards': [] });
    await renderApp('/profile');

    expect(await screen.findByRole('button', { name: ro.cards.qrLabel })).toBeOnTheScreen();
    // A button beside the tabs, not a tab: the bar still has two tabs.
    expect(tabTitles()).toEqual([ro.tabs.cards, ro.tabs.profile]);

    await fireEvent.press(screen.getByRole('button', { name: ro.cards.qrLabel }));

    expect(await screen.findByTestId('full-qr')).toBeOnTheScreen();
    expect(screen).toHavePathname('/qr');
  });

  test.each([
    ['the tab bar button', () => screen.getByTestId('tab-qr')],
    ['the show-code button', () => screen.getByRole('button', { name: ro.cards.showQr })],
    ['the QR tile', () => screen.getByTestId('my-qr')],
  ])('two quick presses on %s open one code screen', async (_name, trigger) => {
    mockApi({ '/me/cards': [] });
    await renderApp();
    await screen.findByRole('button', { name: ro.cards.showQr });

    const target = trigger();
    await fireEvent.press(target);
    await fireEvent.press(target);
    expect(await screen.findByTestId('full-qr')).toBeOnTheScreen();
    expect(screen.getAllByTestId('full-qr')).toHaveLength(1);

    // One close goes back to My cards: there is no second code screen underneath.
    await fireEvent.press(screen.getByRole('button', { name: ro.qr.close }));
    expect(screen).toHavePathname('/');
  });

  test('restores the brightness in the background and on close', async () => {
    mockApi({ '/me/cards': [] });
    await renderApp('/qr');
    expect(await screen.findByTestId('full-qr')).toBeOnTheScreen();
    await act(async () => {});
    expect(Brightness.setBrightnessAsync).toHaveBeenLastCalledWith(1);

    await act(async () => emitAppState('background'));
    expect(Brightness.setBrightnessAsync).toHaveBeenLastCalledWith(0.3);
    await act(async () => emitAppState('active'));
    expect(Brightness.setBrightnessAsync).toHaveBeenLastCalledWith(1);

    await fireEvent.press(screen.getByRole('button', { name: ro.qr.close }));
    await act(async () => {});
    expect(Brightness.setBrightnessAsync).toHaveBeenLastCalledWith(0.3);
  });

  test('still shows the code when brightness cannot be changed', async () => {
    jest.mocked(Brightness.getBrightnessAsync).mockRejectedValue(new Error('no permission'));
    jest.mocked(Brightness.setBrightnessAsync).mockRejectedValue(new Error('no permission'));
    mockApi({ '/me/cards': [] });
    await renderApp('/qr');

    expect(await screen.findByTestId('full-qr')).toBeOnTheScreen();
    await act(async () => {});
    expect(screen.getByText('Ion')).toBeOnTheScreen();
  });
});

test('worst-case data renders in full: long names and rewards, 1/2, 19/20, 12 ready, 30 cards', async () => {
  const longName = 'Cafeneaua și Patiseria „La Bunica Veronica” din Centrul Vechi'.slice(0, 60);
  const longRewardRu = 'Бесплатный большой капучино на овсяном молоке и любой десерт из витрины на ваш выбор при следующем визите в кофейню'.slice(0, 120);
  const cards = [
    { ...ready(longName, 20, 12), rewardTextRu: longRewardRu },
    inProgress('A', 1, 2),
    inProgress('Spălătoria Z', 19, 20),
    ...Array.from({ length: 27 }, (_, i) => inProgress(`Business ${i + 1}`, i % 10, 10)),
  ];
  await setLanguage('ru');
  mockApi({ '/me/cards': cards });
  await renderApp();

  expect(await screen.findByText(longName)).toBeOnTheScreen();
  expect(screen.getByText(longRewardRu)).toBeOnTheScreen();
  expect(screen.getByText('Готовых наград: 12')).toBeOnTheScreen();
  expect(screen.getByText('1/2')).toBeOnTheScreen();
  expect(screen.getByText('19/20')).toBeOnTheScreen();
  expect(screen.getByTestId('my-qr')).toBeOnTheScreen();
  // Nothing user-facing is cut short with an ellipsis.
  const texts = within(screen.getByTestId('cards-list')).getAllByText(/./, { includeHiddenElements: true });
  expect(texts.filter((text) => text.props.numberOfLines !== undefined)).toEqual([]);
});
