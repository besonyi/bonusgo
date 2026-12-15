// Kept outside app/: Expo Router treats every file under app/ as a route.
import { formatMdl, type MeResponse, type ShopCard } from '@bonusgo/shared';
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
import RewardsScreen from '../app/(tabs)/rewards';
import QrScreen from '../app/qr';

jest.mock('@/api/client', () => ({ ...jest.requireActual('@/api/client'), api: jest.fn() }));
const apiMock = jest.mocked(api);

const me = (qr = 'bg1:first-code', firstName: string | null = 'Ion'): MeResponse => ({
  user: { id: 'u1', phone: '+37369123456', firstName, birthday: null, locale: 'ro', qr, memberCode: '' },
  memberships: [],
  isPlatformAdmin: false,
});

type Summary = ShopCard['summary'];
type StampsPart = NonNullable<Summary['stamps']>;
type DiscountPart = NonNullable<Summary['discount']>;

function shop(businessName: string, parts: Partial<Summary>, category: ShopCard['category'] = 'coffee'): ShopCard {
  return {
    businessId: `b-${businessName}`,
    businessName,
    category,
    inkColor: '#7A4A2B',
    summary: { stamps: null, discount: null, points: null, ...parts },
    lastActivityAt: '2026-12-14T10:00:00.000Z',
  };
}
function stampsPart(businessName: string, stamps: number, target: number, readyRewards = 0): StampsPart {
  return {
    enabled: true,
    progress: { stamps, target, readyRewards },
    stampName: 'cafea',
    rewardTextRo: `Recompensă la ${businessName}`,
    rewardTextRu: `Награда в ${businessName}`,
    rewardTextEn: `Reward at ${businessName}`,
  };
}
const card = (name: string, stamps: number, target: number, readyRewards: number) =>
  shop(name, { stamps: stampsPart(name, stamps, target, readyRewards) });
const ready = (name: string, target: number, readyRewards = 1) => card(name, 0, target, readyRewards);
const inProgress = (name: string, stamps: number, target: number) => card(name, stamps, target, 0);
const levels = [
  { spendMinor: 100_000, percent: 3 },
  { spendMinor: 500_000, percent: 5 },
];
function discountPart(spentMinor: number, over: Partial<DiscountPart> = {}): DiscountPart {
  const reached = levels.filter((l) => l.spendMinor <= spentMinor);
  return {
    enabled: true,
    percent: reached.at(-1)?.percent ?? 0,
    spentMinor,
    levels,
    nextLevel: levels.find((l) => l.spendMinor > spentMinor) ?? null,
    endsAt: null,
    ...over,
  };
}
const shopCards = () => screen.getAllByTestId('shop-card');
const mdl = (minor: number) => formatMdl(minor, 'ro');
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A closed card's row: the one button that opens it, named for the business. */
const cardRow = (name: string) => screen.getByRole('button', { name: new RegExp(`^${escape(name)},`) });
async function openCard(name: string) {
  await fireEvent.press(cardRow(name));
}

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
      '(tabs)/rewards': RewardsScreen,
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

test('shows a stamp section, a discount bar and points for a shop running all three', async () => {
  const name = 'Boabe Coffee';
  mockApi({
    '/me/shop-cards': [
      shop(name, { stamps: stampsPart(name, 6, 10), discount: discountPart(320_000), points: { enabled: true, balance: 84, percent: 5 } }),
    ],
  });
  await renderApp();

  expect(await screen.findByText(name)).toBeOnTheScreen();
  expect(screen.getByText('6/10')).toBeOnTheScreen();
  expect(screen.getByText(ro.categories.coffee)).toBeOnTheScreen();
  await openCard(name);
  expect(screen.getAllByTestId('stamp-holes-row', { includeHiddenElements: true })).toHaveLength(1);
  expect(screen.getByText('Încă 3 până la recompensă: Recompensă la Boabe Coffee')).toBeOnTheScreen();
  // The discount: the level dots with their labels, and how far the next level is.
  const bar = screen.getByTestId('discount-bar', { includeHiddenElements: true });
  for (const label of ['3%', mdl(100_000), '5%', mdl(500_000)]) {
    expect(within(bar).getByText(label, { includeHiddenElements: true })).toBeTruthy();
  }
  expect(screen.getByText(`Încă ${mdl(180_000)} până la reducerea de 5%`)).toBeOnTheScreen();
  expect(screen.getByText('84 de puncte')).toBeOnTheScreen();
  expect(screen.getByText('5% din fiecare bon · 1 punct = 1 leu')).toBeOnTheScreen();
  // The row says the headline once; the open parts are one more label, without repeating it.
  expect(cardRow(name).props.accessibilityLabel).toBe(`${name}, ${ro.categories.coffee}, 6 din 10`);
  expect(
    screen.getByLabelText(
      `Încă 3 până la recompensă: Recompensă la Boabe Coffee, Reducerea ta: 3%, Încă ${mdl(180_000)} până la reducerea de 5%, ` +
        '84 de puncte, 5% din fiecare bon · 1 punct = 1 leu',
    ),
  ).toBeOnTheScreen();
});

test('a shop with only a discount shows no stamp grid', async () => {
  mockApi({ '/me/shop-cards': [shop('Casa Verde Market', { discount: discountPart(64_000) }, 'shop')] });
  await renderApp();

  expect(await screen.findByText('Casa Verde Market')).toBeOnTheScreen();
  expect(screen.getByText(ro.categories.shop)).toBeOnTheScreen();
  await openCard('Casa Verde Market');
  expect(screen.queryAllByTestId('stamp-holes-row', { includeHiddenElements: true })).toHaveLength(0);
  // No discount yet: the headline is the spend so far.
  expect(screen.getByText(mdl(64_000))).toBeOnTheScreen();
  expect(screen.getByText(`Încă ${mdl(36_000)} până la reducerea de 3%`)).toBeOnTheScreen();
});

test('a discount end date reads like the Rewards tab: "1 mar. 2027", not "01.03.2027"', async () => {
  mockApi({ '/me/shop-cards': [shop('Luna Nails', { discount: discountPart(120_000, { endsAt: '2027-03-01T12:00:00.000Z' }) }, 'beauty')] });
  await renderApp();

  expect(await screen.findByText('Luna Nails')).toBeOnTheScreen();
  await openCard('Luna Nails');
  expect(screen.getByText(ro.shopCard.discountEnds.replace('{{date}}', '1\u00A0mar.\u00A02027'))).toBeOnTheScreen();
  expect(screen.queryByText(/01\.03\.2027/)).toBeNull();
});

test('keeps the server\'s order and announces a ready reward once', async () => {
  mockApi({ '/me/shop-cards': [ready('AquaWash', 5), inProgress('Cafeneaua X', 6, 10)] });
  await renderApp();

  expect(await screen.findByText('AquaWash')).toBeOnTheScreen();
  // The ready card is one label; the closed card is named by its row button.
  const labels = [shopCards()[0]?.props.accessibilityLabel as string, cardRow('Cafeneaua X').props.accessibilityLabel as string];
  expect(labels[0]?.startsWith('AquaWash')).toBe(true);
  expect(labels[0]?.split(ro.cards.rewardReady)).toHaveLength(2);
  expect(labels[1]?.startsWith('Cafeneaua X')).toBe(true);
  // Nothing else on the screen says it again (no separate banner).
  expect(screen.getAllByLabelText(new RegExp(ro.cards.rewardReady))).toHaveLength(1);
  expect(screen.getByText('5/5')).toBeOnTheScreen();
  expect(screen.getByText(`${ro.cards.rewardReady} · Recompensă la AquaWash`)).toBeOnTheScreen();
});

test('amounts use formatMdl', async () => {
  const top = { spendMinor: 1_000_000, percent: 10 };
  mockApi({
    '/me/shop-cards': [
      shop('Luna Nails', { discount: discountPart(43_650) }, 'beauty'),
      shop('Market Mare', { discount: discountPart(1_234_550, { levels: [top], nextLevel: null, percent: 10 }) }),
    ],
  });
  await renderApp();

  expect(await screen.findByText(mdl(43_650))).toBeOnTheScreen();
  expect(mdl(43_650).replace(/\s/g, ' ')).toBe('436,50 MDL');
  await openCard('Luna Nails');
  await openCard('Market Mare');
  expect(screen.getByText(`Încă ${mdl(56_350)} până la reducerea de 3%`)).toBeOnTheScreen();
  expect(screen.getAllByText(mdl(1_000_000), { includeHiddenElements: true }).length).toBeGreaterThan(0);
  // The top level: no next one to promise.
  expect(screen.getByText('Ai reducerea maximă: 10% la fiecare bon')).toBeOnTheScreen();
});

test('reward text follows the language', async () => {
  await setLanguage('ru'); // before sign-in, so it is only stored on the device
  mockApi({ '/me/shop-cards': [inProgress('Cafeneaua X', 6, 10)] });
  await renderApp();

  await screen.findByText('Cafeneaua X');
  await openCard('Cafeneaua X');
  expect(await screen.findByText(/Награда в Cafeneaua X/)).toBeOnTheScreen();
  expect(screen.queryByText(/Recompensă la Cafeneaua X/)).toBeNull();
});

test('English shows the English reward text, and the Romanian one when it is empty', async () => {
  await setLanguage('en');
  mockApi({ '/me/shop-cards': [inProgress('Cafeneaua X', 6, 10), shop('Barber Y', { stamps: { ...stampsPart('Barber Y', 2, 5), rewardTextEn: null } })] });
  await renderApp();

  await screen.findByText('Cafeneaua X');
  await openCard('Cafeneaua X');
  await openCard('Barber Y');
  expect(await screen.findByText(/Reward at Cafeneaua X/)).toBeOnTheScreen();
  expect(screen.getByText(/Recompensă la Barber Y/)).toBeOnTheScreen();
});

test('more than one ready reward shows the count', async () => {
  mockApi({ '/me/shop-cards': [ready('Barber Y', 5, 12)] });
  await renderApp();

  expect(await screen.findByText(`${ro.cards.rewardsReady.replace('{{count}}', '12')} · Recompensă la Barber Y`)).toBeOnTheScreen();
});

test('a 20-stamp card puts its holes in two rows of ten and keeps the count', async () => {
  mockApi({ '/me/shop-cards': [inProgress('Spălătoria Z', 18, 20)] });
  await renderApp();

  expect(await screen.findByText('18/20')).toBeOnTheScreen();
  await openCard('Spălătoria Z');
  const holeRows = screen.getAllByTestId('stamp-holes-row', { includeHiddenElements: true });
  expect(holeRows).toHaveLength(2);
  for (const row of holeRows) expect(row.children).toHaveLength(10);
});

test('cards are closed by default to one row with a thin progress line', async () => {
  mockApi({ '/me/shop-cards': [inProgress('Cafeneaua X', 6, 10), shop('Casa Verde Market', { discount: discountPart(64_000) })] });
  await renderApp();

  expect(await screen.findByText('Cafeneaua X')).toBeOnTheScreen();
  expect(screen.getByText('6/10')).toBeOnTheScreen();
  expect(screen.getByText(mdl(64_000))).toBeOnTheScreen();
  expect(screen.queryAllByTestId('stamp-holes-row', { includeHiddenElements: true })).toHaveLength(0);
  expect(screen.queryByTestId('discount-bar', { includeHiddenElements: true })).toBeNull();
  expect(screen.getAllByTestId('shop-card-progress', { includeHiddenElements: true })).toHaveLength(2);
  expect(cardRow('Cafeneaua X').props.accessibilityState).toMatchObject({ expanded: false });
});

test('tapping a row opens the card in place and shows its parts; tapping again closes it', async () => {
  mockApi({ '/me/shop-cards': [inProgress('Cafeneaua X', 6, 10)] });
  await renderApp();

  await screen.findByText('Cafeneaua X');
  await openCard('Cafeneaua X');
  expect(cardRow('Cafeneaua X').props.accessibilityState).toMatchObject({ expanded: true });
  expect(screen.getAllByTestId('stamp-holes-row', { includeHiddenElements: true })).toHaveLength(1);
  expect(screen.getByText('Încă 3 până la recompensă: Recompensă la Cafeneaua X')).toBeOnTheScreen();

  await openCard('Cafeneaua X');
  expect(cardRow('Cafeneaua X').props.accessibilityState).toMatchObject({ expanded: false });
  expect(screen.queryAllByTestId('stamp-holes-row', { includeHiddenElements: true })).toHaveLength(0);
});

test('a ready card is open without a tap and has nothing to close', async () => {
  mockApi({ '/me/shop-cards': [ready('AquaWash', 5)] });
  await renderApp();

  expect(await screen.findByText(`${ro.cards.rewardReady} · Recompensă la AquaWash`)).toBeOnTheScreen();
  expect(screen.getAllByTestId('stamp-holes-row', { includeHiddenElements: true })).toHaveLength(1);
  expect(screen.queryByRole('button', { name: /^AquaWash,/ })).toBeNull();
});

test('the closed row reads the headline once', async () => {
  mockApi({ '/me/shop-cards': [inProgress('Cafeneaua X', 6, 10), shop('Luna Nails', { discount: discountPart(320_000) }, 'beauty')] });
  await renderApp();

  await screen.findByText('Cafeneaua X');
  expect(cardRow('Cafeneaua X').props.accessibilityLabel).toBe(`Cafeneaua X, ${ro.categories.coffee}, 6 din 10`);
  expect(cardRow('Luna Nails').props.accessibilityLabel).toBe(`Luna Nails, ${ro.categories.beauty}, Reducerea ta: 3%`);
});

test('a switched-off stamp programme counts nothing down, but a ready reward still shows', async () => {
  mockApi({
    '/me/shop-cards': [
      shop('Off Ready', { stamps: { ...stampsPart('Off Ready', 3, 5, 1), enabled: false } }),
      shop('Off Counting', { stamps: { ...stampsPart('Off Counting', 2, 5), enabled: false }, points: { enabled: true, balance: 12, percent: 5 } }),
    ],
  });
  await renderApp();

  expect(await screen.findByText(`${ro.cards.rewardReady} · Recompensă la Off Ready`)).toBeOnTheScreen();
  // Its stamps cannot grow while the programme is off: no "next card" promise either.
  expect(screen.queryByText(/Cardul următor/)).toBeNull();
  // Without a ready reward the stamps disappear: the headline moves to the points.
  expect(screen.queryByText('2/5')).toBeNull();
  await openCard('Off Counting');
  expect(screen.queryByText(/până la recompensă/)).toBeNull();
  expect(screen.getAllByTestId('stamp-holes-row', { includeHiddenElements: true })).toHaveLength(1); // the ready card's only
  expect(cardRow('Off Counting').props.accessibilityLabel).toBe(`Off Counting, ${ro.categories.coffee}, 12 puncte`);
});

test('empty state', async () => {
  mockApi({ '/me/shop-cards': [] });
  await renderApp();

  expect(await screen.findByText(ro.cards.empty)).toBeOnTheScreen();
  expect(screen.getByTestId('my-qr')).toBeOnTheScreen();
});

test('a failed first load shows the reason and a retry that loads the cards', async () => {
  let fail = true;
  mockApi({
    '/me/shop-cards': () => {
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
    '/me/shop-cards': () => {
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
    '/me/shop-cards': [],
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
    '/me/shop-cards': [],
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
    '/me/shop-cards': [],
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
    '/me/shop-cards': [],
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
  const calls = mockApi({ '/me/shop-cards': [], '/auth/logout': undefined });
  await renderApp('/profile');

  expect(await screen.findByText('+37369123456')).toBeOnTheScreen();
  expect(screen.getByText('Ion')).toBeOnTheScreen();
  // The language is a settings row now (L2-Profile), not the inline RO | RU | EN switch.
  expect(screen.getByRole('button', { name: `${ro.language.label}, ${ro.language.roName}` })).toBeOnTheScreen();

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
    mockApi({ '/me/shop-cards': [] });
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
    mockApi({ '/me/shop-cards': [] });
    await renderApp('/profile');

    const qrButton = await screen.findByRole('button', { name: ro.tabs.myCode });
    expect(qrButton).toBeOnTheScreen();
    // Voice control: the spoken name starts with the label the button shows.
    expect(qrButton.props.accessibilityLabel.startsWith(ro.tabs.myCode)).toBe(true);
    expect(screen.getByText(ro.tabs.myCode)).toBeOnTheScreen();
    // A button beside the tabs, not a tab: the bar has three tabs.
    expect(tabTitles()).toEqual([ro.tabs.cards, ro.tabs.rewards, ro.tabs.profile]);

    await fireEvent.press(screen.getByRole('button', { name: ro.tabs.myCode }));

    expect(await screen.findByTestId('full-qr')).toBeOnTheScreen();
    expect(screen).toHavePathname('/qr');
  });

  test.each([
    ['the tab bar button', () => screen.getByTestId('tab-qr')],
    ['the show-code button', () => screen.getByRole('button', { name: ro.cards.showQr })],
    ['the QR tile', () => screen.getByTestId('my-qr')],
  ])('two quick presses on %s open one code screen', async (_name, trigger) => {
    mockApi({ '/me/shop-cards': [] });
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
    mockApi({ '/me/shop-cards': [] });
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
    mockApi({ '/me/shop-cards': [] });
    await renderApp('/qr');

    expect(await screen.findByTestId('full-qr')).toBeOnTheScreen();
    await act(async () => {});
    expect(screen.getByText('Ion')).toBeOnTheScreen();
  });
});

test('worst-case data renders in full: long Russian names and rewards, all three parts, 0/2, 18/20, 12 ready, top level, zero points, 30 cards', async () => {
  const longName = 'Кофейня и кондитерская «У бабушки Вероники» в Старом центре города'.slice(0, 60);
  const longRewardRu = 'Бесплатный большой капучино на овсяном молоке и любой десерт из витрины на ваш выбор при следующем визите в кофейню'.slice(0, 120);
  const topOnly = { spendMinor: 10_000_000, percent: 50 };
  const cards = [
    shop(longName, {
      stamps: { ...stampsPart(longName, 7, 20, 12), rewardTextRu: longRewardRu },
      discount: discountPart(12_345_678, { levels: [...levels, topOnly], nextLevel: null, percent: 50, endsAt: '2027-03-01T12:00:00.000Z' }),
      points: { enabled: true, balance: 0, percent: 20 },
    }),
    inProgress('A', 0, 2),
    inProgress('Spălătoria Z', 18, 20),
    ...Array.from({ length: 27 }, (_, i) => inProgress(`Business ${i + 1}`, i % 9, 10)),
  ];
  await setLanguage('ru');
  mockApi({ '/me/shop-cards': cards });
  await renderApp();

  expect(await screen.findByText(longName)).toBeOnTheScreen();
  expect(screen.getByText(`Готовых наград: 12 · ${longRewardRu}`)).toBeOnTheScreen();
  expect(screen.getByText('Следующая карта: 7 из 20')).toBeOnTheScreen();
  expect(screen.getByText('У вас максимальная скидка: 50% на каждый чек')).toBeOnTheScreen();
  expect(screen.getByText('Действует до 1\u00A0мар.\u00A02027\u00A0г.')).toBeOnTheScreen();
  expect(screen.getByText('0 баллов')).toBeOnTheScreen();
  expect(screen.getByText('0/2')).toBeOnTheScreen();
  expect(screen.getByText('18/20')).toBeOnTheScreen();
  expect(screen.getByTestId('my-qr')).toBeOnTheScreen();
  // Nothing user-facing is cut short with an ellipsis.
  const texts = within(screen.getByTestId('cards-list')).getAllByText(/./, { includeHiddenElements: true });
  expect(texts.filter((text) => text.props.numberOfLines !== undefined)).toEqual([]);
});
