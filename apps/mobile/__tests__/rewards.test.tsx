// Kept outside app/: Expo Router treats every file under app/ as a route.
import { formatMdl, type MeResponse, type RewardHistoryItem, type ShopCard } from '@bonusgo/shared';
import { fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import { api, ApiError } from '@/api/client';
import { setToken } from '@/api/credentials';
import { i18n, setLanguage } from '@/i18n';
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
import StaffScreen from '../app/staff';

jest.mock('@/api/client', () => ({ ...jest.requireActual('@/api/client'), api: jest.fn() }));
const apiMock = jest.mocked(api);

const me = (): MeResponse => ({
  user: { id: 'u1', phone: '+37369123456', firstName: 'Ion', birthday: null, locale: 'ro', qr: 'bg1:code', memberCode: '482177' },
  memberships: [],
  isPlatformAdmin: false,
});

type Summary = ShopCard['summary'];
type StampsPart = NonNullable<Summary['stamps']>;
type DiscountPart = NonNullable<Summary['discount']>;

function shop(businessName: string, parts: Partial<Summary>, inkColor: ShopCard['inkColor'] = '#7A4A2B'): ShopCard {
  return {
    businessId: `b-${businessName}`,
    businessName,
    category: 'coffee',
    inkColor,
    summary: { stamps: null, discount: null, points: null, ...parts },
    lastActivityAt: '2026-12-14T10:00:00.000Z',
  };
}
function stampsPart(reward: string, stamps: number, target: number, readyRewards = 0, enabled = true): StampsPart {
  return {
    enabled,
    progress: { stamps, target, readyRewards },
    stampName: 'cafea',
    rewardTextRo: reward,
    rewardTextRu: `RU ${reward}`,
    rewardTextEn: `EN ${reward}`,
  };
}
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
function received(businessName: string, reward: string, redeemedAt: string): RewardHistoryItem {
  return { businessId: `b-${businessName}`, businessName, rewardTextRo: reward, rewardTextRu: `RU ${reward}`, rewardTextEn: null, redeemedAt };
}
const mdl = (minor: number) => formatMdl(minor, 'ro');

type Routes = Record<string, unknown>;
function mockApi(routes: Routes) {
  const answers: Routes = { '/me': me(), '/me/shop-cards': [], '/me/rewards/history': [], ...routes };
  apiMock.mockImplementation(async (path, init) => {
    if (!(path in answers)) throw new Error(`unexpected call ${init?.method ?? 'GET'} ${path}`);
    const answer = answers[path];
    return typeof answer === 'function' ? (answer as () => unknown)() : answer;
  });
}

async function renderApp(initialUrl = '/rewards') {
  await setToken('tok');
  return renderRouter(
    {
      _layout: RootLayout,
      '(auth)/_layout': AuthLayout,
      '(auth)/phone': PhoneScreen,
      '(tabs)/_layout': TabsLayout,
      '(tabs)/index': MyCards,
      '(tabs)/rewards': RewardsScreen,
      '(tabs)/profile': ProfileScreen,
      qr: QrScreen,
      staff: StaffScreen,
    },
    { initialUrl },
  );
}

const section = (title: string) => screen.queryByRole('header', { name: title });
const allTitles = [ro.rewards.ready, ro.rewards.discounts, ro.rewards.points, ro.rewards.almost, ro.rewards.history];

beforeEach(() => {
  apiMock.mockReset();
  // Dates are judged against today: an end date in the past, a history year that is not this one.
  jest.useFakeTimers({ now: new Date('2026-12-15T12:00:00Z'), advanceTimers: true });
});
afterEach(async () => {
  jest.useRealTimers();
  await i18n.changeLanguage('ro');
});

describe('each section appears only when it has something', () => {
  test('a customer with everything sees all five sections, in the mock-up order', async () => {
    mockApi({
      '/me/shop-cards': [
        shop('AquaWash', { stamps: stampsPart('Spălare gratuită', 0, 5, 1) }, '#0E7490'),
        shop('Luna Nails', { discount: discountPart(120_000, { endsAt: '2027-12-14T09:00:00.000Z' }) }, '#B03A6E'),
        shop('Boabe Coffee', { points: { enabled: true, balance: 84, percent: 5 } }),
        shop('Barber House', { stamps: stampsPart('Tunsoare gratuită', 4, 6) }, '#2F4BA8'),
        shop('Casa Verde Market', { discount: discountPart(64_000 + 20_000) }, '#5B6B1F'),
      ],
      '/me/rewards/history': [
        received('Boabe Coffee', 'Cafea gratuită', '2026-12-02T10:00:00.000Z'),
        received('AquaWash', 'Spălare gratuită', '2026-11-14T10:00:00.000Z'),
      ],
    });
    await renderApp();

    expect(screen.getByRole('header', { name: ro.rewards.title })).toBeOnTheScreen();
    expect(await screen.findByTestId('reward-ready')).toBeOnTheScreen();
    for (const title of allTitles) expect(section(title)).toBeOnTheScreen();

    // Ready now: the gold card with its reward, and the button that opens the code.
    const ready = screen.getByTestId('reward-ready');
    expect(within(ready).getByText('Spălare gratuită')).toBeOnTheScreen();
    expect(within(ready).getByText('AquaWash')).toBeOnTheScreen();
    expect(within(ready).getByRole('button', { name: ro.rewards.showCode })).toBeOnTheScreen();

    // My discounts: Luna Nails at 3 %, with the end date in the app's language.
    const discount = screen.getByTestId('reward-discount');
    expect(within(discount).getByText('Luna Nails')).toBeOnTheScreen();
    expect(within(discount).getByText('3%')).toBeOnTheScreen();
    expect(within(discount).getByText('La fiecare bon · valabil până la 14 dec. 2027')).toBeOnTheScreen();

    // My points.
    const points = screen.getByTestId('reward-points');
    expect(within(points).getByText('Boabe Coffee')).toBeOnTheScreen();
    expect(within(points).getByText('84 de puncte')).toBeOnTheScreen();

    // Almost there: Barber House is ready after one more stamp (ruling 10: 4 of 6 → one to go),
    // Casa Verde Market is 160 MDL short of 3 % (within 20 % of 1 000 MDL).
    const almost = screen.getAllByTestId('reward-almost');
    expect(almost).toHaveLength(2);
    expect(within(almost[0]!).getByText('Tunsoare gratuită')).toBeOnTheScreen();
    expect(within(almost[0]!).getByText('Barber House · încă 1 până la recompensă')).toBeOnTheScreen();
    expect(within(almost[1]!).getByText('Reducere de 3%')).toBeOnTheScreen();
    expect(within(almost[1]!).getByText(`Casa Verde Market · încă ${mdl(16_000)}`)).toBeOnTheScreen();

    // Received: newest first, as the server sends it.
    const history = screen.getAllByTestId('reward-received');
    expect(history).toHaveLength(2);
    expect(within(history[0]!).getByText('Cafea gratuită')).toBeOnTheScreen();
    expect(within(history[0]!).getByText('Boabe Coffee · 2 decembrie')).toBeOnTheScreen();

    expect(screen.queryByText(ro.rewards.empty)).toBeNull();
  });

  test('only history: just the Received section, no empty message', async () => {
    mockApi({
      '/me/shop-cards': [shop('Boabe Coffee', { stamps: stampsPart('Cafea gratuită', 1, 10), points: { enabled: true, balance: 0, percent: 5 } })],
      '/me/rewards/history': [received('Boabe Coffee', 'Cafea gratuită', '2025-12-02T10:00:00.000Z')],
    });
    await renderApp();

    expect(await screen.findByRole('header', { name: ro.rewards.history })).toBeOnTheScreen();
    // Not this year: the year is said.
    expect(screen.getByText('Boabe Coffee · 2 decembrie 2025')).toBeOnTheScreen();
    for (const title of allTitles.filter((t) => t !== ro.rewards.history)) expect(section(title)).toBeNull();
    expect(screen.queryByText(ro.rewards.empty)).toBeNull();
  });

  test('nothing at all: the empty state in reward wording, and no section', async () => {
    mockApi({ '/me/shop-cards': [shop('Boabe Coffee', { stamps: stampsPart('Cafea gratuită', 0, 10), discount: discountPart(0) })] });
    await renderApp();

    expect(await screen.findByText(ro.rewards.empty)).toBeOnTheScreen();
    expect(ro.rewards.empty).toBe('Prima recompensă te așteaptă');
    for (const title of allTitles) expect(section(title)).toBeNull();
  });

  test('almost there takes stamp cards with 1 or 2 left, not 3, not a switched-off programme, not a ready card', async () => {
    mockApi({
      '/me/shop-cards': [
        shop('Two Left', { stamps: stampsPart('R2', 3, 6) }),
        shop('Three Left', { stamps: stampsPart('R3', 2, 6) }),
        shop('Switched Off', { stamps: stampsPart('R0', 4, 6, 0, false) }),
        shop('Discount Far', { discount: discountPart(300_000) }),
        shop('Discount Top', { discount: discountPart(600_000) }),
        shop('Discount Off', { discount: discountPart(450_000, { enabled: false }) }),
      ],
    });
    await renderApp();

    expect(await screen.findByRole('header', { name: ro.rewards.almost })).toBeOnTheScreen();
    const almost = screen.getAllByTestId('reward-almost');
    expect(almost).toHaveLength(1);
    expect(within(almost[0]!).getByText('Two Left · încă 2 până la recompensă')).toBeOnTheScreen();
  });
});

test('an ended discount is not listed', async () => {
  mockApi({
    '/me/shop-cards': [
      // The server zeroes an ended percent, but a stale answer may still carry it: the date decides.
      shop('Ended Nails', { discount: discountPart(450_000, { endsAt: '2026-01-01T00:00:00.000Z' }) }),
      shop('Zero Market', { discount: discountPart(50_000) }),
    ],
  });
  await renderApp();

  expect(await screen.findByText(ro.rewards.empty)).toBeOnTheScreen();
  expect(section(ro.rewards.discounts)).toBeNull();
  // Nor is it "almost" at the next level: its spend starts again at the next purchase.
  expect(section(ro.rewards.almost)).toBeNull();
  expect(screen.queryByText(/Ended Nails/)).toBeNull();
});

test('a discount with no end date says only that it applies to every bill', async () => {
  mockApi({ '/me/shop-cards': [shop('Luna Nails', { discount: discountPart(600_000) })] });
  await renderApp();

  const discount = await screen.findByTestId('reward-discount');
  expect(within(discount).getByText('5%')).toBeOnTheScreen();
  expect(within(discount).getByText(ro.rewards.discountEvery)).toBeOnTheScreen();
});

test('a switched-off programme keeps its ready reward, discount and points (ruling 6)', async () => {
  mockApi({
    '/me/shop-cards': [
      shop('Off Shop', {
        stamps: stampsPart('Cafea gratuită', 0, 5, 2, false),
        discount: discountPart(120_000, { enabled: false }),
        points: { enabled: false, balance: 12, percent: 5 },
      }),
    ],
  });
  await renderApp();

  const ready = await screen.findByTestId('reward-ready');
  expect(within(ready).getByText('Recompense gata: 2')).toBeOnTheScreen();
  expect(screen.getByTestId('reward-discount')).toBeOnTheScreen();
  expect(within(screen.getByTestId('reward-points')).getByText('12 puncte')).toBeOnTheScreen();
});

test('the ready card button opens the code', async () => {
  mockApi({ '/me/shop-cards': [shop('AquaWash', { stamps: stampsPart('Spălare gratuită', 0, 5, 1) })] });
  await renderApp();

  await fireEvent.press(await screen.findByRole('button', { name: ro.rewards.showCode }));

  expect(await screen.findByTestId('full-qr')).toBeOnTheScreen();
  expect(screen).toHavePathname('/qr');
});

test('every card is read as one label', async () => {
  mockApi({
    '/me/shop-cards': [
      shop('AquaWash', { stamps: stampsPart('Spălare gratuită', 0, 5, 1) }),
      shop('Luna Nails', { discount: discountPart(120_000, { endsAt: '2027-12-14T09:00:00.000Z' }) }),
      shop('Boabe Coffee', { points: { enabled: true, balance: 84, percent: 5 } }),
    ],
    '/me/rewards/history': [received('Boabe Coffee', 'Cafea gratuită', '2026-12-02T10:00:00.000Z')],
  });
  await renderApp();

  expect(await screen.findByLabelText(`Spălare gratuită, AquaWash, ${ro.cards.rewardReady}`)).toBeOnTheScreen();
  expect(screen.getByLabelText('Luna Nails, Reducerea ta: 3%, La fiecare bon · valabil până la 14 dec. 2027')).toBeOnTheScreen();
  expect(screen.getByLabelText(`Boabe Coffee, 84 de puncte, ${ro.rewards.pointsSpend}`)).toBeOnTheScreen();
  expect(screen.getByLabelText('Cafea gratuită, Boabe Coffee · 2 decembrie')).toBeOnTheScreen();
});

test('reads in Russian, with the Russian reward text and date', async () => {
  await setLanguage('ru');
  mockApi({
    '/me': { ...me(), user: { ...me().user, locale: 'ru' } },
    '/me/shop-cards': [
      shop('Автомойка «Чистая волна» на Ботанике', { stamps: stampsPart('Мойка', 0, 5, 1) }),
      shop('Luna Nails', { discount: discountPart(120_000, { endsAt: '2027-12-14T09:00:00.000Z' }) }),
    ],
  });
  await renderApp();

  expect(await screen.findByText('RU Мойка')).toBeOnTheScreen();
  expect(screen.getByRole('header', { name: ru.rewards.title })).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: ru.rewards.showCode })).toBeOnTheScreen();
  expect(screen.getByText(/действует до 14 дек\. 2027/)).toBeOnTheScreen();
});

test('the Rewards tab, after My cards and the QR button, opens this screen', async () => {
  mockApi({ '/me/shop-cards': [shop('AquaWash', { stamps: stampsPart('Spălare gratuită', 0, 5, 1) })] });
  await renderApp('/');

  await fireEvent.press(await screen.findByRole('button', { name: new RegExp(`^${ro.tabs.rewards}`) }));

  expect(await screen.findByRole('header', { name: ro.rewards.title })).toBeOnTheScreen();
  expect(screen).toHavePathname('/rewards');
});

test('a failed first load says why and a retry loads the tab', async () => {
  let fail = true;
  mockApi({
    '/me/shop-cards': [shop('AquaWash', { stamps: stampsPart('Spălare gratuită', 0, 5, 1) })],
    '/me/rewards/history': () => {
      if (fail) throw new ApiError('network');
      return [];
    },
  });
  await renderApp();

  expect(await screen.findByText(ro.errors.network)).toBeOnTheScreen();
  fail = false;
  await fireEvent.press(screen.getByRole('button', { name: ro.common.retry }));
  expect(await screen.findByTestId('reward-ready')).toBeOnTheScreen();
});
