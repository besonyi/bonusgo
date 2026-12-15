// Kept outside app/: Expo Router treats every file under app/ as a route.
import { formatMdl, LIMITS, type CustomerSummary, type Lookup, type MeResponse, type Programs, type Progress, type VisitResult } from '@bonusgo/shared';
import * as Camera from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { Alert, AppState, Linking, StyleSheet, type AppStateStatus } from 'react-native';
import { api, ApiError } from '@/api/client';
import { setMode, setToken, type AppMode } from '@/api/credentials';
import { i18n, setLanguage } from '@/i18n';
import { palettes } from '@/theme/tokens';
import ro from '@/i18n/ro.json';
import en from '@/i18n/en.json';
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

type Permission = { granted: boolean; canAskAgain: boolean; status: string };
const setCameraPermission = (Camera as unknown as { __setCameraPermission(now: Permission, afterAsking?: Permission): void })
  .__setCameraPermission;
const notAsked: Permission = { granted: false, canAskAgain: true, status: 'undetermined' };
const granted: Permission = { granted: true, canAskAgain: true, status: 'granted' };
const refused: Permission = { granted: false, canAskAgain: false, status: 'denied' };

const validQr = `bg1:${'a'.repeat(43)}`;
const otherQr = `bg1:${'b'.repeat(43)}`;

const business = (n: number, locations = 1): MeResponse['memberships'][number] => ({
  businessId: `b${n}`,
  businessName: `Cafeneaua ${n}`,
  businessStatus: 'approved',
  role: 'staff',
  locations: Array.from({ length: locations }, (_, j) => ({ id: j === 0 && n === 1 ? 'l1' : `l${n}${j}`, address: `Strada ${n}, nr. ${j + 1}` })),
});
const me = (memberships = [business(1)]): MeResponse => ({
  user: { id: 'staff1', phone: '+37369000001', firstName: 'Ion', birthday: null, locale: 'ro', qr: 'bg1:staff', memberCode: '' },
  memberships,
  isPlatformAdmin: false,
});

const progress = (stamps: number, readyRewards = 0, target = 10): Progress => ({ stamps, target, readyRewards });
const stampsPart = (p: Progress, enabled = true): CustomerSummary['stamps'] => ({
  enabled,
  progress: p,
  stampName: 'cafea',
  rewardTextRo: 'O cafea gratuită',
  rewardTextRu: 'Бесплатный кофе',
  rewardTextEn: 'A free coffee',
});
const discountPart = (percent: number, spentMinor = 320_000): CustomerSummary['discount'] => ({
  enabled: true,
  percent,
  spentMinor,
  levels: [
    { spendMinor: 100_000, percent: 3 },
    { spendMinor: 1_000_000, percent: 5 },
  ],
  nextLevel: percent >= 5 ? null : { spendMinor: percent >= 3 ? 1_000_000 : 100_000, percent: percent >= 3 ? 5 : 3 },
  endsAt: null,
});
const pointsPart = (balance: number, enabled = true): CustomerSummary['points'] => ({ enabled, balance, percent: 5 });
/** A customer at a shop; by default one with stamps only. `summary` adds or replaces programme parts. */
const found = (overrides: Partial<Lookup> = {}, summary: Partial<CustomerSummary> = {}): Lookup => {
  const p = overrides.progress === undefined ? progress(2) : overrides.progress;
  const parts: CustomerSummary = { stamps: p && stampsPart(p), discount: null, points: null, ...summary };
  return { customer: { id: 'u1', firstName: 'Ana', phoneTail: '456' }, cooldownSecondsLeft: 0, billCooldownSecondsLeft: 0, ...overrides, progress: parts.stamps?.progress ?? null, summary: parts };
};
/** A customer at a shop running all three programmes: 2/10 stamps, 3 % discount, 84 points. */
const everything = (overrides: Partial<Lookup> = {}, summary: Partial<CustomerSummary> = {}) =>
  found(overrides, { discount: discountPart(3), points: pointsPart(84), ...summary });
const undoUntil = () => new Date(Date.now() + 600_000).toISOString();
const done = (p: Progress, eventId = 'e1') => ({ eventId, progress: p, undoUntil: undoUntil() });
const visited = (p: Progress | null, extra: Partial<VisitResult> = {}): VisitResult => ({
  eventId: 'e1',
  undoUntil: undoUntil(),
  summary: { stamps: p && stampsPart(p), discount: null, points: null },
  receipt: null,
  rewardEarned: false,
  cooldownSecondsLeft: 120,
  billCooldownSecondsLeft: extra.receipt ? 120 : 0,
  ...extra,
});
const undone = (p: Progress) => ({ progress: p, summary: { stamps: stampsPart(p), discount: null, points: null } });
const programs = (overrides: Partial<Programs> = {}): Programs => ({
  stamps: {
    stampName: 'cafea',
    stampsRequired: 10,
    rewardTextRo: 'O cafea gratuită',
    rewardTextRu: 'Бесплатный кофе',
    rewardTextEn: 'A free coffee',
    welcomeBonus: 0,
    enabled: true,
    stampPer: 'visit',
  },
  discount: null,
  points: null,
  maxBillMinor: 1_000_000,
  inkColor: null,
  ...overrides,
});

type Init = { method?: string; body?: unknown; timeoutMs?: number };
type Call = { path: string; body: Record<string, unknown> };
type Routes = Record<string, unknown | ((init?: Init) => unknown)>;
let calls: Call[] = [];
const apiCalls = (suffix: string) => calls.filter((call) => call.path.endsWith(suffix));

/** Answers by path; a function value is called (it may throw or return a promise). Every call is recorded. */
function mockApi(routes: Routes) {
  calls = [];
  const answers: Routes = { '/me': me(), '/me/shop-cards': [], '/businesses/b1/lookup': found(), '/businesses/b1/programs': programs(), ...routes };
  apiMock.mockImplementation(async (path, init) => {
    calls.push({ path, body: (init?.body ?? {}) as Record<string, unknown> });
    if (!(path in answers)) throw new Error(`unexpected call ${init?.method ?? 'GET'} ${path}`);
    const answer = answers[path];
    return typeof answer === 'function' ? answer(init) : answer;
  });
  return answers;
}

/** Signed in on this phone; staff mode unless the customer side is asked for. */
async function renderApp(initialUrl = '/staff', mode: AppMode = 'staff', staffModeText = ro.staff.mode) {
  await setToken('tok');
  await setMode(mode);
  const result = await renderRouter(
    {
      _layout: RootLayout,
      '(auth)/_layout': AuthLayout,
      '(auth)/phone': PhoneScreen,
      '(tabs)/_layout': TabsLayout,
      '(tabs)/index': MyCards,
      '(tabs)/rewards': RewardsScreen, '(tabs)/profile': ProfileScreen,
      qr: QrScreen,
      staff: StaffScreen,
    },
    { initialUrl },
  );
  if (mode === 'staff') await screen.findByText(staffModeText);
  else await screen.findByRole('button', { name: tabName(ro.tabs.profile) });
  return result;
}

const camera = () => screen.getByTestId('scanner-camera');
async function fireScan(text: string) {
  const onBarcodeScanned = (await screen.findByTestId('scanner-camera')).props.onBarcodeScanned as (r: { data: string }) => void;
  await act(async () => onBarcodeScanned({ data: text }));
}
const press = (text: string) => fireEvent.press(screen.getByText(text));
const button = (name: string) => screen.getByRole('button', { name });
const tabName = (title: string) => new RegExp(`^${title}`);
const tab = (title: string) => screen.queryByRole('button', { name: tabName(title) });
const stampButton = () => screen.getByTestId('stamp-button');
const STAMP = ro.scan.customer.stamp;
/** Types on the bill keypad, one key per character (`<` erases). */
const typeBill = async (text: string) => {
  for (const key of text) await fireEvent.press(screen.getByTestId(`key-${key === '<' ? 'back' : key}`));
};

function emitAppState(state: AppStateStatus) {
  const results = jest.mocked(AppState.addEventListener).mock.results;
  jest.mocked(AppState.addEventListener).mock.calls.forEach(([type, listener], i) => {
    const subscription = results[i]?.value as { remove: jest.Mock } | undefined;
    if (type === 'change' && !subscription?.remove.mock.calls.length) listener(state);
  });
}

beforeEach(() => {
  apiMock.mockReset();
  jest.mocked(AppState.addEventListener).mockClear();
  jest.mocked(Haptics.notificationAsync).mockClear();
  jest.mocked(Haptics.impactAsync).mockClear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

afterEach(async () => {
  jest.useRealTimers();
  jest.mocked(Alert.alert).mockRestore();
  await i18n.changeLanguage('ro');
});

describe('staff mode', () => {
  test('the customer side has no Scan tab, even for staff of an approved business', async () => {
    mockApi({});
    await renderApp('/', 'customer');
    const titles = [ro.tabs.cards, ro.tabs.rewards, ro.tabs.profile];
    const tabs = screen
      .getAllByRole('button')
      .map((button) => titles.find((title) => String(button.props.accessibilityLabel ?? button.props['aria-label']).startsWith(title)))
      .filter(Boolean);
    expect(tabs).toEqual(titles);
    expect(screen.queryByTestId('scanner-camera')).toBeNull();
  });

  test('opens on the scanner, with no customer tabs', async () => {
    mockApi({});
    await renderApp();

    expect(await screen.findByTestId('scanner-camera')).toBeOnTheScreen();
    expect(tab(ro.tabs.cards)).toBeNull();
    expect(tab(ro.tabs.rewards)).toBeNull();
    expect(tab(ro.tabs.profile)).toBeNull();
  });

  test('a number that is not staff anywhere is told so and can go on as a customer', async () => {
    mockApi({ '/me': me([{ ...business(1), businessStatus: 'pending' }]) });
    await renderApp();

    expect(await screen.findByText(ro.staff.notAdded.title.replace('{{phone}}', '+37369000001'))).toBeOnTheScreen();
    expect(screen.queryByTestId('scanner-camera')).toBeNull();
    await press(ro.staff.notAdded.asCustomer);

    expect(await screen.findByRole('header', { name: ro.cards.title })).toBeOnTheScreen();
  });

  test('the scanner appears when the profile is reloaded on returning to the app with a new membership', async () => {
    const answers = mockApi({ '/me': me([]) });
    await renderApp();
    expect(await screen.findByText(ro.staff.notAdded.asCustomer)).toBeOnTheScreen();

    answers['/me'] = me();
    await act(async () => emitAppState('active'));

    expect(await screen.findByTestId('scanner-camera')).toBeOnTheScreen();
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  test('Ieși asks first, then signs out to the sign-in page', async () => {
    mockApi({ '/auth/logout': undefined });
    await renderApp();
    await fireEvent.press(await screen.findByRole('button', { name: ro.staff.signOut }));

    expect(Alert.alert).toHaveBeenCalledTimes(1);
    const [, , buttons] = jest.mocked(Alert.alert).mock.calls[0];
    await act(async () => buttons?.find((b) => b.style === 'destructive')?.onPress?.());

    expect(await screen.findByLabelText(ro.phone.label)).toBeOnTheScreen();
    expect(apiCalls('/auth/logout')).toHaveLength(1);
  });
});

describe('the Level 2 look', () => {
  test('the staff header shows the shop and Ieși', async () => {
    mockApi({ '/me': me([{ ...business(1), businessName: 'Автомоечный комплекс самообслуживания «Чистая волна» на Ботанике' }]) });
    await renderApp();

    const header = await screen.findByTestId('staff-header');
    expect(within(header).getByText(ro.staff.mode)).toBeOnTheScreen();
    // A long name wraps in full; nothing in the header is cut short.
    const name = within(header).getByText('Автомоечный комплекс самообслуживания «Чистая волна» на Ботанике');
    expect(name.props.numberOfLines).toBeUndefined();
    expect(within(header).getByText('Strada 1, nr. 1')).toBeOnTheScreen();
    expect(within(header).getByRole('button', { name: ro.staff.signOut })).toBeOnTheScreen();
    // Dark in both schemes, like the camera under it.
    expect(StyleSheet.flatten(header.props.style).backgroundColor).toBe('#1B1D22');
  });

  test('the torch is one switch named for its visible label, on or off by its state, in every language', async () => {
    mockApi({});
    await renderApp();

    const torch = await screen.findByRole('switch', { name: ro.scan.camera.torch });
    expect(torch).not.toBeChecked();
    expect(within(torch).getByText(ro.scan.camera.torch)).toBeOnTheScreen();
    await fireEvent.press(torch);
    expect(screen.getByRole('switch', { name: ro.scan.camera.torch })).toBeChecked();
    expect(camera().props.enableTorch).toBe(true);
    await fireEvent.press(screen.getByRole('switch', { name: ro.scan.camera.torch }));
    expect(screen.getByRole('switch', { name: ro.scan.camera.torch })).not.toBeChecked();

    await act(async () => setLanguage('ru'));
    expect(await screen.findByRole('switch', { name: ru.scan.camera.torch })).toBeOnTheScreen();
    await act(async () => setLanguage('en'));
    expect(await screen.findByRole('switch', { name: en.scan.camera.torch })).toBeOnTheScreen();
  });

  test('the camera hint and the looking line sit on a dark scrim, and the bar buttons do not move when pressed', async () => {
    let answer: (value: unknown) => void = () => {};
    mockApi({ '/businesses/b1/lookup': () => new Promise((resolve) => (answer = resolve)) });
    await renderApp();

    const hint = await screen.findByTestId('camera-hint');
    expect(StyleSheet.flatten(hint.props.style).backgroundColor).toBe(palettes.dark.scrim);
    expect(within(hint).getByText(ro.scan.camera.hint)).toBeOnTheScreen();

    const codeButton = screen.getByRole('button', { name: ro.scan.code.open });
    fireEvent(codeButton, 'pressIn');
    expect(StyleSheet.flatten(screen.getByRole('button', { name: ro.scan.code.open }).props.style).transform).toBeUndefined();
    fireEvent(codeButton, 'pressOut');

    await fireScan(validQr);
    const looking = await screen.findByTestId('camera-hint');
    expect(StyleSheet.flatten(looking.props.style).backgroundColor).toBe(palettes.dark.scrim);
    expect(within(looking).getByText(ro.scan.camera.looking)).toBeOnTheScreen();
    await act(async () => answer(found()));
  });

  test('an error state says whether anything was recorded', async () => {
    mockApi({
      '/businesses/b1/lookup': () => {
        throw new ApiError('network');
      },
    });
    await renderApp();

    await fireScan(validQr);

    // A lookup records nothing: the title says so, the body says why.
    expect(await screen.findByRole('alert', { name: `${ro.scan.problem.nothingTitle}. ${ro.errors.network}` })).toBeOnTheScreen();
    expect(camera().props.onBarcodeScanned).toEqual(expect.any(Function));
  });
});

describe('where the stamps go', () => {
  test('one business with one location is shown without asking and cannot be changed', async () => {
    mockApi({});
    await renderApp();

    expect(await screen.findByText('Cafeneaua 1')).toBeOnTheScreen();
    expect(screen.getByText('Strada 1, nr. 1')).toBeOnTheScreen();
    expect(screen.queryByText(ro.scan.place.change)).toBeNull();
    expect(camera()).toBeOnTheScreen();
  });

  test('two businesses: choose first, then the choice shows in the header and can be changed', async () => {
    jest.useFakeTimers();
    mockApi({ '/me': me([business(1), business(2, 2)]), '/businesses/b2/lookup': found(), '/businesses/b2/visits': () => visited(progress(3)) });
    await renderApp();

    expect(await screen.findByText(ro.scan.place.title)).toBeOnTheScreen();
    expect(screen.queryByTestId('scanner-camera')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Cafeneaua 2, Strada 2, nr. 2'));

    expect(await screen.findByTestId('scanner-camera')).toBeOnTheScreen();
    expect(screen.getByText('Cafeneaua 2')).toBeOnTheScreen();
    await fireScan(validQr);
    await press(STAMP);
    expect(await screen.findByText(ro.scan.done.stampedOne)).toBeOnTheScreen();
    expect(apiCalls('/b2/visits')[0].body).toMatchObject({ locationId: 'l21' });
    await act(async () => jest.advanceTimersByTimeAsync(500)); // a result ignores "next" for a moment
    await press(ro.scan.done.next);

    await press(ro.scan.place.change);
    expect(await screen.findByText(ro.scan.place.title)).toBeOnTheScreen();
    expect(screen.getByLabelText('Cafeneaua 2, Strada 2, nr. 2')).toBeChecked();
    await fireEvent.press(screen.getByLabelText('Cafeneaua 1, Strada 1, nr. 1'));
    expect(await screen.findByText('Cafeneaua 1')).toBeOnTheScreen();
  });
});

describe('scanning', () => {
  test('scan then +1 sends one stamp request', async () => {
    mockApi({ '/businesses/b1/visits': () => visited(progress(3)) });
    await renderApp();

    await fireScan(validQr);
    await fireEvent.press(await screen.findByText(STAMP));

    expect(apiCalls('/lookup')[0].body).toEqual({ qr: validQr });
    expect(apiCalls('/visits')).toHaveLength(1);
    expect(apiCalls('/visits')[0].body).toEqual({ stamps: 1, customerId: 'u1', locationId: 'l1', idempotencyKey: expect.any(String) });
    expect(apiCalls('/visits')[0].body.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(await screen.findByText('3/10')).toBeTruthy();
    expect(screen.getByText(ro.scan.done.stampedOne)).toBeOnTheScreen();
    expect(screen.getByText('Ana')).toBeOnTheScreen();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Success);
  });

  test('a second tap while the first is being sent does not send a second request', async () => {
    let answer: (value: unknown) => void = () => {};
    mockApi({ '/businesses/b1/visits': () => new Promise((resolve) => (answer = resolve)) });
    await renderApp();
    await fireScan(validQr);

    await fireEvent.press(await screen.findByText(STAMP));
    await waitFor(() => expect(stampButton()).toBeDisabled());
    expect(stampButton()).toBeBusy();
    await fireEvent.press(stampButton());
    expect(button(ro.scan.customer.another)).toBeDisabled();
    expect(button(ro.scan.customer.more)).toBeDisabled();

    await act(async () => answer(visited(progress(3))));
    expect(await screen.findByText('3/10')).toBeOnTheScreen();
    expect(apiCalls('/visits')).toHaveLength(1);
  });

  test('a code that is not a BonusGo code shows "unknown" without asking the server, and the scanner keeps working', async () => {
    mockApi({ '/businesses/b1/visits': () => visited(progress(3)) });
    await renderApp();

    await fireScan('https://example.com/pay?id=42');

    expect(await screen.findByText(ro.scan.camera.unknownTitle)).toBeOnTheScreen();
    expect(apiCalls('/lookup')).toHaveLength(0);
    expect(camera().props.onBarcodeScanned).toEqual(expect.any(Function));
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Error);

    await fireScan(validQr);
    expect(await screen.findByText('2/10')).toBeOnTheScreen();
    expect(screen.queryByText(ro.scan.camera.unknownTitle)).toBeNull();
  });

  test('a code the server no longer knows (regenerated) shows "unknown" and the scanner keeps working', async () => {
    const answers = mockApi({
      '/businesses/b1/lookup': () => {
        throw new ApiError('unknown_card');
      },
    });
    await renderApp();

    await fireScan(validQr);
    expect(await screen.findByText(ro.scan.camera.unknownTitle)).toBeOnTheScreen();
    expect(camera().props.onBarcodeScanned).toEqual(expect.any(Function));

    answers['/businesses/b1/lookup'] = found();
    await fireScan(otherQr);
    expect(await screen.findByText('2/10')).toBeOnTheScreen();
  });

  test.each([
    ['self_stamp_forbidden', ro.errors.self_stamp_forbidden],
    ['no_program', ro.errors.no_program],
    ['network', ro.errors.network],
    ['internal', ro.errors.internal],
  ] as const)('a lookup that fails with %s says why and returns to scanning', async (code, message) => {
    mockApi({
      '/businesses/b1/lookup': () => {
        throw new ApiError(code);
      },
    });
    await renderApp();

    await fireScan(validQr);

    expect(await screen.findByText(message)).toBeOnTheScreen();
    expect(camera().props.onBarcodeScanned).toEqual(expect.any(Function));
  });

  test('the same code held in front of the camera is looked up once; reading stops while a customer is shown', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-14T10:00:00Z'));
    let fail = true;
    mockApi({
      '/businesses/b1/lookup': () => {
        if (fail) throw new ApiError('network');
        return found();
      },
    });
    await renderApp();

    await fireScan(validQr);
    await fireScan(validQr);
    await fireScan(validQr);
    expect(apiCalls('/lookup')).toHaveLength(1);

    fail = false;
    await act(async () => jest.advanceTimersByTimeAsync(3000));
    await fireScan(validQr);
    expect(apiCalls('/lookup')).toHaveLength(2);
    expect(await screen.findByText('2/10')).toBeOnTheScreen();
    // Paused, not ignored: the camera is still there for the next customer, with no handler.
    const hidden = screen.getByTestId('scanner-camera', { includeHiddenElements: true });
    expect(hidden.props.onBarcodeScanned).toBeUndefined();
  });

  test('after "Scan another" the same customer can be scanned again at once', async () => {
    mockApi({});
    await renderApp();

    await fireScan(validQr);
    await press(ro.scan.customer.another);
    await fireScan(validQr);

    expect(apiCalls('/lookup')).toHaveLength(2);
    expect(await screen.findByText('2/10')).toBeOnTheScreen();
  });

  test('the camera is released in the background, and the torch goes off with it', async () => {
    mockApi({});
    await renderApp();
    await fireEvent.press(await screen.findByRole('switch', { name: ro.scan.camera.torch }));
    expect(camera().props.enableTorch).toBe(true);
    // One stable name, the visible "Lanternă"; on or off is the switch's state.
    expect(screen.getByRole('switch', { name: ro.scan.camera.torch })).toBeChecked();

    await act(async () => emitAppState('background'));
    expect(screen.queryByTestId('scanner-camera', { includeHiddenElements: true })).toBeNull();
    await act(async () => emitAppState('active'));
    expect(await screen.findByTestId('scanner-camera')).toBeOnTheScreen();
    expect(camera().props.barcodeScannerSettings).toEqual({ barcodeTypes: ['qr'] });
  });
});

describe('the customer panel', () => {
  test('per visit the stepper starts at 1 and corrects the stamps of this visit, up to the max', async () => {
    mockApi({ '/businesses/b1/visits': () => visited(progress(5)) });
    await renderApp();
    await fireScan(validQr);

    expect(await screen.findByTestId('stamp-count')).toHaveTextContent('1');
    expect(screen.getByText(ro.scan.customer.thisVisit)).toBeOnTheScreen();
    expect(button(ro.scan.customer.fewer)).toBeDisabled();
    for (let i = 0; i < LIMITS.maxStampsPerScan + 2; i += 1) await fireEvent.press(button(ro.scan.customer.more));
    expect(screen.getByTestId('stamp-count')).toHaveTextContent(String(LIMITS.maxStampsPerScan));
    expect(button(ro.scan.customer.more)).toBeDisabled();
    await fireEvent.press(button(ro.scan.customer.fewer));
    await fireEvent.press(button(ro.scan.customer.fewer));
    expect(apiCalls('/visits')).toHaveLength(0);

    await press(ro.scan.customer.stampMany.replace('{{count}}', '3'));
    expect(await screen.findByText('5/10')).toBeOnTheScreen();
    expect(apiCalls('/visits')).toHaveLength(1);
    expect(apiCalls('/visits')[0].body).toMatchObject({ stamps: 3 });
    expect(apiCalls('/visits')[0].body).not.toHaveProperty('billMinor');
    expect(screen.getByText(ro.scan.done.stampedMany.replace('{{amount}}', '3'))).toBeOnTheScreen();
  });

  test('per item the stepper counts the items bought', async () => {
    mockApi({
      '/businesses/b1/programs': programs({
        stamps: { ...programs().stamps!, stampPer: 'item' },
      }),
      '/businesses/b1/visits': () => visited(progress(4)),
    });
    await renderApp();
    await fireScan(validQr);

    expect(await screen.findByText(ro.scan.customer.itemsLabel)).toBeOnTheScreen();
    await fireEvent.press(button(ro.scan.customer.more));
    await press(ro.scan.customer.stampMany.replace('{{count}}', '2'));
    expect(await screen.findByText('4/10')).toBeOnTheScreen();
    expect(apiCalls('/visits')[0].body).toMatchObject({ stamps: 2 });
  });

  test('a customer without a first name gets a neutral placeholder; ready rewards show as a count', async () => {
    mockApi({ '/businesses/b1/lookup': found({ customer: { id: 'u1', firstName: null, phoneTail: '456' }, progress: progress(19, 12, 20) }) });
    await renderApp();

    await fireScan(validQr);

    expect(await screen.findByText(ro.scan.customer.noName)).toBeOnTheScreen();
    expect(screen.getByText('19/20')).toBeOnTheScreen();
    expect(screen.getByText(ro.cards.rewardsReady.replace('{{count}}', '12'))).toBeOnTheScreen();
    expect(screen.getAllByTestId('stamp-holes-row', { includeHiddenElements: true })).toHaveLength(2);
    expect(screen.getByLabelText(`Client, 19 din 20 ștampile. ${ro.cards.rewardsReady.replace('{{count}}', '12')}`)).toBeOnTheScreen();
  });

  test('a business without a stamp programme shows the customer with no stamp section', async () => {
    mockApi({ '/businesses/b1/lookup': found({ progress: null }, { discount: discountPart(0, 64_000) }) });
    await renderApp();

    await fireScan(validQr);

    expect(await screen.findByText('Ana')).toBeOnTheScreen();
    expect(screen.queryByTestId('stamp-button')).toBeNull();
    expect(screen.queryByLabelText(ro.scan.customer.more)).toBeNull();
    expect(screen.queryByText(/\d+\/\d+/)).toBeNull();
    expect(screen.queryByTestId('stamp-holes-row', { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByText(ro.scan.customer.redeem)).toBeNull();
    expect(screen.getByText(ro.scan.customer.another)).toBeOnTheScreen();
  });

  test('cooldown disables stamping but not Redeem', async () => {
    jest.useFakeTimers();
    mockApi({
      '/businesses/b1/lookup': found({ progress: progress(1, 1), cooldownSecondsLeft: 3 }),
      '/businesses/b1/redemptions': () => done(progress(1, 0), 'e2'),
      '/businesses/b1/visits': () => visited(progress(2, 1)),
    });
    await renderApp();
    await fireScan(validQr);

    expect(await screen.findByText(ro.scan.customer.cooldown.replace('{{time}}', '0:03'))).toBeOnTheScreen();
    expect(stampButton()).toBeDisabled();
    expect(button(ro.scan.customer.more)).toBeDisabled();
    expect(button(ro.scan.customer.redeem)).toBeEnabled();

    // The countdown runs on the phone and gives the buttons back at zero, without another lookup.
    await act(async () => jest.advanceTimersByTimeAsync(1000));
    expect(screen.getByText(ro.scan.customer.cooldown.replace('{{time}}', '0:02'))).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTimeAsync(2000));
    expect(screen.queryByText(/0:0\d/)).toBeNull();
    expect(stampButton()).toBeEnabled();
    expect(apiCalls('/lookup')).toHaveLength(1);

    await press(ro.scan.customer.redeem);
    expect(await screen.findByText(ro.scan.done.redeemed)).toBeOnTheScreen();
    expect(apiCalls('/redemptions')[0].body).toMatchObject({ customerId: 'u1', locationId: 'l1' });
    expect(apiCalls('/redemptions')[0].body).not.toHaveProperty('amount');
  });

  test('a cooldown answer to the stamp itself is shown as the same countdown', async () => {
    mockApi({
      '/businesses/b1/visits': () => {
        throw new ApiError('cooldown', 95);
      },
    });
    await renderApp();
    await fireScan(validQr);

    await fireEvent.press(await screen.findByText(STAMP));

    // A stamp-only visit at a stamp shop: the stamp wording, as a failure that says nothing was recorded.
    expect(await screen.findByText(ro.scan.customer.cooldown.replace('{{time}}', '1:35'))).toBeOnTheScreen();
    expect(screen.getByText(ro.scan.problem.nothingTitle)).toBeOnTheScreen();
    expect(stampButton()).toBeDisabled();
  });

  test('at a shop without stamps the cooldown after a visit is said neutrally', async () => {
    mockApi({ '/businesses/b1/lookup': found({ progress: null, billCooldownSecondsLeft: 90 }, { points: pointsPart(84) }) });
    await renderApp();
    await fireScan(validQr);

    expect(await screen.findByText(ro.scan.customer.cooldownAny.replace('{{time}}', '1:30'))).toBeOnTheScreen();
    expect(screen.queryByText(/ștampil/)).toBeNull();
    expect(screen.getByTestId('bill-button')).toBeDisabled();
  });

  test('right after a stamp the stamps cool but the bill does not: Enter the bill stays enabled (I1)', async () => {
    mockApi({ '/businesses/b1/lookup': everything({ cooldownSecondsLeft: 100 }) });
    await renderApp();
    await fireScan(validQr);

    expect(await screen.findByText(ro.scan.customer.cooldown.replace('{{time}}', '1:40'))).toBeOnTheScreen();
    expect(stampButton()).toBeDisabled();
    expect(button(ro.scan.customer.more)).toBeDisabled();
    expect(screen.getByTestId('bill-button')).toBeEnabled();
  });

  test('right after a bill the bill cools and the stamp does not, said without stamp wording (I1)', async () => {
    mockApi({ '/businesses/b1/lookup': everything({ billCooldownSecondsLeft: 100 }) });
    await renderApp();
    await fireScan(validQr);

    expect(await screen.findByText(ro.scan.customer.cooldownBill.replace('{{time}}', '1:40'))).toBeOnTheScreen();
    expect(screen.queryByText(/peste \d:\d\d/, { exact: false })).toHaveTextContent(/^Bonul/);
    expect(screen.getByTestId('bill-button')).toBeDisabled();
    expect(stampButton()).toBeEnabled();
  });

  test('when both cool, one neutral notice and both controls off', async () => {
    mockApi({ '/businesses/b1/lookup': everything({ cooldownSecondsLeft: 90, billCooldownSecondsLeft: 100 }) });
    await renderApp();
    await fireScan(validQr);

    expect(await screen.findByText(ro.scan.customer.cooldownAny.replace('{{time}}', '1:40'))).toBeOnTheScreen();
    expect(stampButton()).toBeDisabled();
    expect(screen.getByTestId('bill-button')).toBeDisabled();
  });
});

describe('when the answer does not come', () => {
  test('Try again after a network error reuses the idempotency key', async () => {
    let attempts = 0;
    mockApi({
      '/businesses/b1/visits': () => {
        attempts += 1;
        if (attempts === 1) throw new ApiError('network');
        return visited(progress(3));
      },
    });
    await renderApp();
    await fireScan(validQr);

    await fireEvent.press(await screen.findByText(STAMP));
    expect(await screen.findByText(ro.scan.problem.unsureTitle)).toBeOnTheScreen();
    expect(screen.getByText(ro.scan.problem.unsureBody)).toBeOnTheScreen();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Error);
    // Until the answer is known there is one thing to do: no fresh +1 that could stamp twice.
    expect(screen.queryByText(STAMP)).toBeNull();
    expect(screen.queryByLabelText(ro.scan.customer.more)).toBeNull();

    await press(ro.common.retry);
    expect(await screen.findByText('3/10')).toBeOnTheScreen();

    expect(apiCalls('/visits')).toHaveLength(2);
    expect(apiCalls('/visits')[1].body.idempotencyKey).toBe(apiCalls('/visits')[0].body.idempotencyKey);
    expect(apiCalls('/visits')[1].body).toEqual(apiCalls('/visits')[0].body);
    expect(screen.queryByText(ro.scan.problem.unsureTitle)).toBeNull();
  });

  test('a new tap after a refusal gets a new key', async () => {
    let attempts = 0;
    mockApi({
      '/businesses/b1/visits': () => {
        attempts += 1;
        if (attempts === 1) throw new ApiError('validation');
        return visited(progress(3));
      },
    });
    await renderApp();
    await fireScan(validQr);

    await fireEvent.press(await screen.findByText(STAMP));
    expect(await screen.findByText(ro.scan.problem.nothingTitle)).toBeOnTheScreen();
    expect(screen.getByText(ro.errors.validation)).toBeOnTheScreen();
    expect(screen.queryByText(ro.common.retry)).toBeNull();

    await press(STAMP);
    expect(await screen.findByText('3/10')).toBeOnTheScreen();
    expect(apiCalls('/visits')[1].body.idempotencyKey).not.toBe(apiCalls('/visits')[0].body.idempotencyKey);
  });

  test('after 8 seconds without an answer the screen says it is still trying', async () => {
    jest.useFakeTimers();
    let answer: (value: unknown) => void = () => {};
    mockApi({ '/businesses/b1/visits': () => new Promise((resolve) => (answer = resolve)) });
    await renderApp();
    await fireScan(validQr);
    await fireEvent.press(await screen.findByText(STAMP));

    await act(async () => jest.advanceTimersByTimeAsync(7900));
    expect(screen.queryByText(ro.scan.customer.slow)).toBeNull();
    await act(async () => jest.advanceTimersByTimeAsync(200));
    expect(screen.getByText(ro.scan.customer.slow)).toBeOnTheScreen();
    expect(apiMock.mock.calls.find(([path]) => path.endsWith('/visits'))?.[1]).toMatchObject({ timeoutMs: 20000 });

    await act(async () => answer(visited(progress(3))));
    expect(await screen.findByText('3/10')).toBeOnTheScreen();
    expect(screen.queryByText(ro.scan.customer.slow)).toBeNull();
  });
});

describe('the result', () => {
  /** A result ignores taps for a moment (see "a double tap"); tests that act on it wait that out. */
  const afterGuard = () => act(async () => jest.advanceTimersByTimeAsync(500));

  async function stampOnce(routes: Routes, lookup = found()) {
    jest.useFakeTimers();
    mockApi({ '/businesses/b1/lookup': lookup, '/businesses/b1/visits': () => visited(progress(3)), ...routes });
    await renderApp();
    await fireScan(validQr);
    await fireEvent.press(await screen.findByText(STAMP));
    await screen.findByText(ro.scan.done.next);
  }

  test('returns to scanning by itself after 8 seconds', async () => {
    jest.useFakeTimers();
    await stampOnce({});
    expect(screen.getByText(ro.scan.done.autoNext)).toBeOnTheScreen();

    await act(async () => jest.advanceTimersByTimeAsync(7900));
    expect(screen.getByText('3/10')).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTimeAsync(200));

    expect(screen.queryByText('3/10')).toBeNull();
    expect(camera().props.onBarcodeScanned).toEqual(expect.any(Function));
  });

  test('a result with a receipt stays until the cashier moves on, with no auto-return caption (I2)', async () => {
    jest.useFakeTimers();
    const receipt = { billMinor: 45_000, discountPercent: 3, discountMinor: 1_350, pointsUsed: 0, payMinor: 43_650, pointsEarned: 21 };
    mockApi({
      '/businesses/b1/lookup': everything(),
      '/businesses/b1/programs': programs({ points: { enabled: true, percent: 5 } }),
      '/businesses/b1/visits': () => visited(progress(3), { receipt }),
    });
    await renderApp();
    await fireScan(validQr);
    await fireEvent.press(await screen.findByTestId('bill-button'));
    await typeBill('450');
    await fireEvent.press(screen.getByTestId('bill-confirm'));
    expect(await screen.findByText(ro.scan.done.visit)).toBeOnTheScreen();
    expect(screen.queryByText(ro.scan.done.autoNext)).toBeNull();

    await act(async () => jest.advanceTimersByTimeAsync(30_000));
    expect(screen.getByLabelText(`${ro.scan.done.pay}: ${formatMdl(43_650, 'ro')}`)).toBeOnTheScreen();
    expect(screen.getByText(ro.scan.done.undoVisit)).toBeOnTheScreen();

    await press(ro.scan.done.next);
    expect(await screen.findByTestId('scanner-camera')).toBeOnTheScreen();
  });

  test('a touch on the result keeps it on screen', async () => {
    jest.useFakeTimers();
    await stampOnce({});

    await fireEvent(screen.getByTestId('customer-card'), 'touchStart');
    await act(async () => jest.advanceTimersByTimeAsync(20000));

    expect(screen.getByText('3/10')).toBeOnTheScreen();
    expect(screen.queryByText(ro.scan.done.autoNext)).toBeNull();
  });

  test('does not return while the app is in the background, and starts counting again on return', async () => {
    jest.useFakeTimers();
    await stampOnce({});

    await act(async () => jest.advanceTimersByTimeAsync(5000));
    await act(async () => emitAppState('background'));
    await act(async () => jest.advanceTimersByTimeAsync(20000));
    expect(screen.getByText('3/10')).toBeOnTheScreen();

    await act(async () => emitAppState('active'));
    await act(async () => jest.advanceTimersByTimeAsync(7900));
    expect(screen.getByText('3/10')).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTimeAsync(200));
    expect(screen.queryByText('3/10')).toBeNull();
  });

  test('does not return while an undo is in flight', async () => {
    jest.useFakeTimers();
    let answer: (value: unknown) => void = () => {};
    await stampOnce({ '/businesses/b1/events/e1/undo': () => new Promise((resolve) => (answer = resolve)) });

    await act(async () => jest.advanceTimersByTimeAsync(7000));
    await press(ro.scan.done.undoVisit);
    await act(async () => jest.advanceTimersByTimeAsync(5000));
    expect(button(ro.scan.done.undoVisit)).toBeBusy();
    expect(button(ro.scan.done.next)).toBeDisabled();

    await act(async () => answer(undone(progress(2))));
    expect(await screen.findByText(ro.scan.done.undone)).toBeOnTheScreen();
    expect(screen.getByText('2/10')).toBeOnTheScreen();
  });

  test('a double tap meant for +1 does nothing to the result: it is not dismissed, redeemed or undone', async () => {
    await stampOnce({ '/businesses/b1/visits': () => visited(progress(3, 1)) });

    await press(ro.scan.done.next);
    await press(ro.scan.customer.redeem);
    await press(ro.scan.done.undoVisit);

    expect(screen.getByText('3/10')).toBeOnTheScreen();
    expect(apiCalls('/redemptions')).toHaveLength(0);
    expect(apiCalls('/undo')).toHaveLength(0);

    await afterGuard();
    await press(ro.scan.done.next);
    expect(screen.queryByText('3/10')).toBeNull();
  });

  test('Undo takes the stamp back and is not offered twice', async () => {
    await stampOnce({ '/businesses/b1/events/e1/undo': undone(progress(2)) });
    await afterGuard();

    await press(ro.scan.done.undoVisit);

    expect(await screen.findByText(ro.scan.done.undone)).toBeOnTheScreen();
    expect(screen.getByText('2/10')).toBeOnTheScreen();
    expect(apiCalls('/events/e1/undo')).toHaveLength(1);
    expect(screen.queryByText(ro.scan.done.undoVisit)).toBeNull();
  });

  test('Undo goes away when the window ends', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-14T10:00:00Z'));
    await stampOnce({});
    await fireEvent(screen.getByTestId('customer-card'), 'touchStart');
    expect(screen.getByText(ro.scan.done.undoVisit)).toBeOnTheScreen();

    await act(async () => jest.advanceTimersByTimeAsync(LIMITS.undoWindowSeconds * 1000 - 1000));
    expect(screen.getByText(ro.scan.done.undoVisit)).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTimeAsync(1500));
    expect(screen.queryByText(ro.scan.done.undoVisit)).toBeNull();
    expect(screen.getByText('3/10')).toBeOnTheScreen();
  });

  test.each(['undo_not_allowed', 'undo_conflict'] as const)(
    'an undo refused with %s says it cannot be undone here and that the owner can correct it',
    async (code) => {
      jest.useFakeTimers();
      await stampOnce({
        '/businesses/b1/events/e1/undo': () => {
          throw new ApiError(code);
        },
      });
      await afterGuard();

      await press(ro.scan.done.undoVisit);

      expect(await screen.findByText(ro.scan.problem.undoRefusedTitle)).toBeOnTheScreen();
      expect(screen.getByText(ro.scan.problem.undoRefusedBody)).toBeOnTheScreen();
      expect(screen.getByText('3/10')).toBeOnTheScreen();
      expect(screen.queryByText(ro.scan.done.undoVisit)).toBeNull();
      // A failure stays until the staff member has seen it.
      await act(async () => jest.advanceTimersByTimeAsync(20000));
      expect(screen.getByText(ro.scan.problem.undoRefusedTitle)).toBeOnTheScreen();
    },
  );

  test('a stamp that fills the card shows the reward as ready, with Redeem', async () => {
    await stampOnce(
      { '/businesses/b1/visits': () => visited(progress(0, 1), { rewardEarned: true }), '/businesses/b1/redemptions': () => done(progress(0, 0), 'e2') },
      found({ progress: progress(9) }),
    );

    expect(screen.getByText(ro.scan.done.rewardEarned)).toBeOnTheScreen();
    expect(screen.getByText('0/10')).toBeOnTheScreen();
    await afterGuard();
    await press(ro.scan.customer.redeem);

    expect(await screen.findByText(ro.scan.done.redeemed)).toBeOnTheScreen();
    expect(apiCalls('/redemptions')).toHaveLength(1);
    expect(screen.getByText(ro.scan.done.undoRedeem)).toBeOnTheScreen();
    expect(screen.queryByText(ro.scan.customer.redeem)).toBeNull();
  });

  test('no_reward_ready says nothing was recorded and stops offering Redeem', async () => {
    mockApi({
      '/businesses/b1/lookup': found({ progress: progress(1, 1) }),
      '/businesses/b1/redemptions': () => {
        throw new ApiError('no_reward_ready');
      },
    });
    await renderApp();
    await fireScan(validQr);

    await fireEvent.press(await screen.findByText(ro.scan.customer.redeem));

    expect(await screen.findByText(ro.scan.problem.nothingTitle)).toBeOnTheScreen();
    expect(screen.getByText(ro.errors.no_reward_ready)).toBeOnTheScreen();
    expect(screen.queryByText(ro.scan.customer.redeem)).toBeNull();
    expect(screen.getByText(STAMP)).toBeOnTheScreen();
  });
});

describe('losing access while the app is open', () => {
  test.each(['forbidden', 'business_not_approved'] as const)('%s refreshes the session', async (code) => {
    mockApi({
      '/me': me([business(1), business(2)]),
      '/businesses/b1/visits': () => {
        throw new ApiError(code);
      },
    });
    await renderApp();
    await fireEvent.press(await screen.findByLabelText('Cafeneaua 1, Strada 1, nr. 1'));
    await fireScan(validQr);
    const before = apiCalls('/me').length;

    await fireEvent.press(await screen.findByText(STAMP));

    // Still staff somewhere: the scanner stays, the message shows on the scanner and nothing was stamped.
    expect(await screen.findByText(ro.errors[code])).toBeOnTheScreen();
    expect(apiCalls('/me')).toHaveLength(before + 1);
    expect(screen.queryByText('2/10')).toBeNull();
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  test('when the membership is gone the scanner goes and the user is told why', async () => {
    const answers = mockApi({
      '/businesses/b1/visits': () => {
        throw new ApiError('forbidden');
      },
    });
    await renderApp();
    await fireScan(validQr);
    answers['/me'] = me([]);

    await fireEvent.press(await screen.findByText(STAMP));

    expect(await screen.findByRole('header', { name: ro.scan.accessLost.title })).toBeOnTheScreen();
    expect(screen.getByText(ro.scan.accessLost.body)).toBeOnTheScreen();
    expect(screen.queryByTestId('scanner-camera', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText(ro.staff.notAdded.asCustomer)).toBeOnTheScreen();
  });

  test('a lookup refused because the business was suspended also removes the scanner', async () => {
    const answers = mockApi({
      '/businesses/b1/lookup': () => {
        throw new ApiError('business_not_approved');
      },
    });
    await renderApp();
    answers['/me'] = me([{ ...business(1), businessStatus: 'suspended' }]);

    await fireScan(validQr);

    expect(await screen.findByRole('header', { name: ro.scan.accessLost.title })).toBeOnTheScreen();
    expect(screen.queryByTestId('scanner-camera', { includeHiddenElements: true })).toBeNull();
  });
});

describe('camera permission', () => {
  test('is asked for in context with the reason, and the camera starts once it is given', async () => {
    setCameraPermission(notAsked, granted);
    mockApi({});
    await renderApp();

    expect(await screen.findByText(ro.scan.permission.why)).toBeOnTheScreen();
    expect(screen.queryByTestId('scanner-camera')).toBeNull();
    await press(ro.scan.permission.allow);

    expect(await screen.findByTestId('scanner-camera')).toBeOnTheScreen();
  });

  test('when refused, the screen says how to turn it on, opens the settings, and phone lookup still works', async () => {
    setCameraPermission(refused);
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    mockApi({});
    await renderApp();

    expect(await screen.findByText(ro.scan.permission.deniedTitle)).toBeOnTheScreen();
    expect(screen.getByText(ro.scan.permission.deniedBody)).toBeOnTheScreen();
    await press(ro.scan.permission.openSettings);
    expect(openSettings).toHaveBeenCalledTimes(1);

    // Turned on in the settings: back in the app the camera starts without another tap.
    setCameraPermission(granted);
    await act(async () => emitAppState('active'));
    expect(await screen.findByTestId('scanner-camera')).toBeOnTheScreen();
    openSettings.mockRestore();
  });
});

describe('phone lookup', () => {
  async function openPhoneLookup(routes: Routes) {
    setCameraPermission(refused);
    mockApi(routes);
    await renderApp();
    await fireEvent.press(await screen.findByText(ro.scan.code.open));
    await fireEvent.press(await screen.findByText(ro.scan.phone.open)); // the fallback under the code form
    return screen.findByLabelText(ro.scan.phone.label);
  }

  test('finds the customer by a number in any form and shows the same panel', async () => {
    jest.useFakeTimers();
    mockApi({ '/businesses/b1/visits': () => visited(progress(3)) });
    await renderApp();
    await fireEvent.press(await screen.findByText(ro.scan.code.open));
    await fireEvent.press(await screen.findByText(ro.scan.phone.open)); // the fallback under the code form
    // Typing takes a while: the camera is let go meanwhile.
    expect(screen.queryByTestId('scanner-camera', { includeHiddenElements: true })).toBeNull();
    const field = await screen.findByLabelText(ro.scan.phone.label);
    expect(field.props.keyboardType).toBe('phone-pad');

    await fireEvent.changeText(field, ' 069 123 456 ');
    await press(ro.scan.phone.submit);

    expect(await screen.findByText('2/10')).toBeOnTheScreen();
    expect(apiCalls('/lookup')[0].body).toEqual({ phone: '069 123 456' });
    await press(STAMP);
    expect(await screen.findByText('3/10')).toBeOnTheScreen();

    // The result goes back to the scanner by itself, not to the phone form.
    await act(async () => jest.advanceTimersByTimeAsync(8100));
    expect(await screen.findByTestId('scanner-camera')).toBeOnTheScreen();
    expect(screen.queryByLabelText(ro.scan.phone.label)).toBeNull();
  });

  test('an empty number is not sent', async () => {
    await openPhoneLookup({});

    await press(ro.scan.phone.submit);

    expect(await screen.findByText(ro.phone.empty)).toBeOnTheScreen();
    expect(apiCalls('/lookup')).toHaveLength(0);
  });

  test('an unknown number says so and keeps the form', async () => {
    const field = await openPhoneLookup({
      '/businesses/b1/lookup': () => {
        throw new ApiError('unknown_card');
      },
    });

    await fireEvent.changeText(field, '069000000');
    await press(ro.scan.phone.submit);

    expect(await screen.findByText(ro.scan.phone.notFound)).toBeOnTheScreen();
    expect(screen.getByLabelText(ro.scan.phone.label).props.value).toBe('069000000');
  });

  test('rate_limited explains the wait in minutes and that scanning still works', async () => {
    const field = await openPhoneLookup({
      '/businesses/b1/lookup': () => {
        throw new ApiError('rate_limited', 1750);
      },
    });

    await fireEvent.changeText(field, '069000000');
    await press(ro.scan.phone.submit);

    expect(await screen.findByText(ro.scan.phone.rateLimited.replace('{{minutes}}', '30'))).toBeOnTheScreen();
    await fireEvent.press(button(ro.scan.code.back));
    expect(await screen.findByText(ro.scan.permission.deniedTitle)).toBeOnTheScreen();
  });
});

describe('a bill amount', () => {
  const mdl = (minor: number) => formatMdl(minor, 'ro');
  const confirmLabel = (minor: number) => ro.scan.bill.confirm.replace('{{amount}}', mdl(minor));
  const RECEIPT = {
    billMinor: 45_000,
    discountPercent: 3,
    discountMinor: 1_350,
    pointsUsed: 0,
    payMinor: 43_650,
    pointsEarned: 21,
  };

  async function openKeypad(
    routes: Routes = {},
    lookup = everything(),
    progs = programs({
      discount: {
        enabled: true,
        levels: [{ spendMinor: 100_000, percent: 3 }],
        validityMonths: null,
      },
      points: { enabled: true, percent: 5 },
    }),
    staffModeText = ro.staff.mode,
  ) {
    mockApi({
      '/businesses/b1/lookup': lookup,
      '/businesses/b1/programs': progs,
      ...routes,
    });
    await renderApp('/staff', 'staff', staffModeText);
    await fireScan(validQr);
    await fireEvent.press(await screen.findByTestId('bill-button'));
    await screen.findByTestId('bill-confirm');
  }

  // Review Focus line 1: what reaches the server for each typed bill.
  test.each([
    ['450', '450', 45_000],
    ['450,5', '450,5', 45_050],
    ['450,50', '450,50', 45_050],
    ['0450', '450', 45_000],
    ['450,505', '450,50', 45_050],
  ])('typing %s on the keypad shows %s and sends %i bani', async (typed, shown, minor) => {
    await openKeypad({
      '/businesses/b1/visits': () => visited(progress(3), { receipt: RECEIPT }),
    });

    await typeBill(typed);
    expect(screen.getByTestId('bill-amount')).toHaveTextContent(`${shown} MDL`);
    await fireEvent.press(screen.getByTestId('bill-confirm'));

    expect(await screen.findByText(ro.scan.done.visit)).toBeOnTheScreen();
    expect(apiCalls('/visits')).toHaveLength(1);
    expect(apiCalls('/visits')[0].body.billMinor).toBe(minor);
  });

  test('the discount and the amount to collect follow the amount as it is typed', async () => {
    await openKeypad();
    expect(button(ro.scan.bill.confirmEmpty)).toBeDisabled();

    await typeBill('450');
    expect(screen.getByText(ro.scan.bill.discount.replace('{{percent}}', '3'))).toBeOnTheScreen();
    expect(screen.getByText(`−${mdl(1_350)}`)).toBeOnTheScreen();
    expect(screen.getByLabelText(`${ro.scan.bill.pay}: ${mdl(43_650)}`)).toBeOnTheScreen();
    expect(button(confirmLabel(43_650))).toBeEnabled();
    expect(screen.getByText(ro.scan.bill.earns.replace('{{what}}', '+1 ștampilă și +21 de puncte'))).toBeOnTheScreen();

    await typeBill('<<');
    expect(screen.getByTestId('bill-amount')).toHaveTextContent('4 MDL');
  });

  test('a bill over the ceiling disables confirm and shows the ceiling', async () => {
    await openKeypad(
      {},
      everything(),
      programs({
        points: { enabled: true, percent: 5 },
        maxBillMinor: 300_000,
      }),
    );
    expect(screen.getByText(ro.scan.bill.ceiling.replace('{{max}}', mdl(300_000)))).toBeOnTheScreen();

    await typeBill('3000,01');
    expect(screen.getByText(ro.scan.bill.overCeiling.replace('{{max}}', mdl(300_000)))).toBeOnTheScreen();
    expect(screen.getByTestId('bill-confirm')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('bill-confirm'));
    expect(apiCalls('/visits')).toHaveLength(0);

    await typeBill('<<<');
    expect(screen.getByTestId('bill-confirm')).toBeEnabled();
  });

  test('stamp and bill go out as one visit with one key', async () => {
    await openKeypad({
      '/businesses/b1/visits': () => visited(progress(3), { receipt: RECEIPT }),
    });
    await fireEvent.press(button(ro.scan.bill.back));
    await fireEvent.press(button(ro.scan.customer.more)); // two stamps on this visit
    await fireEvent.press(screen.getByTestId('bill-button'));

    await typeBill('450');
    const confirm = screen.getByTestId('bill-confirm');
    await fireEvent.press(confirm);
    await fireEvent.press(confirm); // a double tap still sends one visit

    expect(await screen.findByText(ro.scan.done.visit)).toBeOnTheScreen();
    expect(apiCalls('/visits')).toHaveLength(1);
    expect(apiCalls('/visits')[0].body).toEqual({
      customerId: 'u1',
      locationId: 'l1',
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      stamps: 2,
      billMinor: 45_000,
    });
    expect(apiCalls('/stamps')).toHaveLength(0);
  });

  test('the result shows the receipt lines and the stamp progress', async () => {
    const after = {
      stamps: stampsPart(progress(3)),
      discount: discountPart(3, 365_000),
      points: pointsPart(105),
    };
    await openKeypad({
      '/businesses/b1/visits': () => ({
        ...visited(progress(3), { receipt: RECEIPT }),
        summary: after,
      }),
    });
    await typeBill('450');
    await fireEvent.press(screen.getByTestId('bill-confirm'));

    expect(await screen.findByText(ro.scan.done.visit)).toBeOnTheScreen();
    expect(screen.getByText(`Ana · ${ro.scan.done.stampedOne}`)).toBeOnTheScreen();
    expect(screen.getByText('3/10')).toBeOnTheScreen();
    expect(screen.getByLabelText(`${ro.scan.done.bill}: ${mdl(45_000)}`)).toBeOnTheScreen();
    expect(screen.getByLabelText(`${ro.scan.done.discount.replace('{{percent}}', '3')}: −${mdl(1_350)}`)).toBeOnTheScreen();
    expect(screen.getByLabelText(`${ro.scan.done.pay}: ${mdl(43_650)}`)).toBeOnTheScreen();
    expect(screen.getByLabelText(`${ro.scan.done.pointsEarned}: +21`)).toBeOnTheScreen();
    expect(screen.getByLabelText(`${ro.scan.done.pointsTotal}: 105 puncte`)).toBeOnTheScreen(); // ro: 101–119 take no "de"
  });

  test('a shop with only points shows no stamp button', async () => {
    mockApi({
      '/businesses/b1/lookup': found({ progress: null }, { points: pointsPart(84) }),
      '/businesses/b1/programs': programs({
        stamps: null,
        points: { enabled: true, percent: 5 },
      }),
    });
    await renderApp();
    await fireScan(validQr);

    expect(await screen.findByLabelText(`${ro.scan.customer.points}: 84 de puncte`)).toBeOnTheScreen();
    expect(screen.queryByTestId('stamp-button')).toBeNull();
    expect(screen.queryByText(STAMP)).toBeNull();
    expect(screen.queryByText(ro.scan.customer.stampsLabel)).toBeNull();
    expect(screen.getByTestId('bill-button')).toBeEnabled();
  });

  test('a shop with stamps only offers no bill amount', async () => {
    mockApi({});
    await renderApp();
    await fireScan(validQr);
    expect(await screen.findByTestId('stamp-button')).toBeOnTheScreen();
    expect(screen.queryByTestId('bill-button')).toBeNull();
  });

  test('paying with points caps at the amount to collect', async () => {
    await openKeypad(
      {
        '/businesses/b1/visits': () =>
          visited(progress(3), {
            receipt: {
              ...RECEIPT,
              billMinor: 10_000,
              discountMinor: 300,
              pointsUsed: 97,
              payMinor: 0,
              pointsEarned: 0,
            },
          }),
      },
      everything({}, { points: pointsPart(500) }),
    );
    expect(screen.getByText(ro.scan.bill.usePoints_other.replace('{{count}}', '500'))).toBeOnTheScreen();

    await typeBill('100');
    // 100 MDL − 3 % leaves 97 MDL: 97 points at most, though the customer holds 500.
    await fireEvent.press(
      screen.getByRole('switch', {
        name: ro.scan.bill.usePoints_other.replace('{{count}}', '97'),
      }),
    );
    expect(screen.getByRole('switch')).toBeChecked();
    expect(screen.getByLabelText(`${ro.scan.bill.pay}: ${mdl(0)}`)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('bill-confirm'));

    expect(await screen.findByText(ro.scan.done.visit)).toBeOnTheScreen();
    expect(apiCalls('/visits')[0].body).toMatchObject({
      billMinor: 10_000,
      pointsToUse: 97,
    });
  });

  test('no points offer when the balance is 0', async () => {
    await openKeypad({}, everything({}, { points: pointsPart(0) }));
    expect(screen.queryByRole('switch')).toBeNull();
  });

  test('a lost answer retries the visit under the same key', async () => {
    let attempts = 0;
    await openKeypad({
      '/businesses/b1/visits': () => {
        attempts += 1;
        if (attempts === 1) throw new ApiError('network');
        return visited(progress(3), { receipt: RECEIPT });
      },
    });
    await typeBill('450');
    await fireEvent.press(
      screen.getByRole('switch', {
        name: ro.scan.bill.usePoints_other.replace('{{count}}', '84'),
      }),
    );
    await fireEvent.press(screen.getByTestId('bill-confirm'));

    expect(await screen.findByText(ro.scan.problem.unsureTitle)).toBeOnTheScreen();
    // Until the answer is known the amount is frozen and there is no fresh confirm.
    expect(screen.queryByTestId('bill-confirm')).toBeNull();
    expect(screen.getByTestId('key-1')).toBeDisabled();
    await press(ro.common.retry);

    expect(await screen.findByText(ro.scan.done.visit)).toBeOnTheScreen();
    expect(apiCalls('/visits')).toHaveLength(2);
    expect(apiCalls('/visits')[1].body).toEqual(apiCalls('/visits')[0].body);
    expect(apiCalls('/visits')[0].body).toMatchObject({
      billMinor: 45_000,
      pointsToUse: 84,
      stamps: 1,
    });
  });

  test('undo of a visit takes back the whole visit and shows the restored customer', async () => {
    jest.useFakeTimers();
    const restored = {
      progress: null,
      summary: {
        stamps: null,
        discount: discountPart(3),
        points: pointsPart(84),
      },
    };
    await openKeypad(
      {
        '/businesses/b1/visits': () => ({
          ...visited(null, { receipt: RECEIPT }),
          summary: {
            stamps: null,
            discount: discountPart(3, 365_000),
            points: pointsPart(105),
          },
        }),
        '/businesses/b1/events/e1/undo': restored,
      },
      everything({ progress: null }, { stamps: null }),
      programs({ stamps: null, points: { enabled: true, percent: 5 } }),
    );
    await typeBill('450');
    await fireEvent.press(screen.getByTestId('bill-confirm'));
    expect(await screen.findByText(ro.scan.done.visit)).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTimeAsync(500));

    await press(ro.scan.done.undoVisit);

    expect(await screen.findByText(ro.scan.done.undone)).toBeOnTheScreen();
    expect(apiCalls('/events/e1/undo')).toHaveLength(1);
    expect(screen.queryByText(ro.scan.done.undoVisit)).toBeNull();
    // A shop without stamps: no empty stamp card after the undo.
    expect(screen.queryByText(/\d+\/\d+/)).toBeNull();
    expect(screen.queryByTestId('stamp-holes-row', { includeHiddenElements: true })).toBeNull();
  });

  test('not_enough_points shows its message and keeps the customer on screen', async () => {
    await openKeypad({
      '/businesses/b1/visits': () => {
        throw new ApiError('not_enough_points');
      },
    });
    await typeBill('450');
    await fireEvent.press(
      screen.getByRole('switch', {
        name: ro.scan.bill.usePoints_other.replace('{{count}}', '84'),
      }),
    );
    await fireEvent.press(screen.getByTestId('bill-confirm'));

    expect(await screen.findByText(ro.scan.problem.nothingTitle)).toBeOnTheScreen();
    expect(screen.getByText(ro.scan.problem.notEnoughPoints)).toBeOnTheScreen();
    expect(screen.getByText('Ana')).toBeOnTheScreen();
    expect(screen.getByTestId('bill-amount')).toHaveTextContent('450 MDL');
    // The old balance is no longer offered, so ticking it again cannot repeat the refusal (T8).
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByTestId('bill-confirm')).toBeEnabled();
    expect(screen.queryByTestId('scanner-camera')).toBeNull();
  });

  test('with a bill the stamps may be set to 0 for a second purchase the same day', async () => {
    await openKeypad({ '/businesses/b1/visits': () => visited(progress(2), { receipt: RECEIPT }) });
    expect(button(ro.scan.customer.fewer)).toBeEnabled();
    await fireEvent.press(button(ro.scan.customer.fewer));
    expect(screen.getByTestId('stamp-count')).toHaveTextContent('0');
    expect(button(ro.scan.customer.fewer)).toBeDisabled();
    await typeBill('450');
    expect(screen.queryByText(/\+1 ștampilă/)).toBeNull();
    await fireEvent.press(screen.getByTestId('bill-confirm'));

    expect(await screen.findByText(ro.scan.done.visit)).toBeOnTheScreen();
    expect(apiCalls('/visits')[0].body).toMatchObject({ stamps: 0, billMinor: 45_000 });
  });

  test('a server cooldown for the bill on the keypad step says nothing was recorded and keeps the amount', async () => {
    await openKeypad({
      '/businesses/b1/visits': () => {
        throw new ApiError('cooldown', 95, undefined, 'bill');
      },
    });
    await typeBill('450');
    await fireEvent.press(screen.getByTestId('bill-confirm'));

    expect(await screen.findByText(ro.scan.problem.nothingTitle)).toBeOnTheScreen();
    expect(screen.getByText(ro.scan.customer.cooldownBill.replace('{{time}}', '1:35'))).toBeOnTheScreen();
    expect(screen.queryByText(ro.scan.customer.cooldown.replace('{{time}}', '1:35'))).toBeNull();
    expect(screen.getByTestId('bill-amount')).toHaveTextContent('450 MDL');
    expect(screen.getByTestId('bill-confirm')).toBeDisabled();
  });

  test('the red cooldown notice goes when its countdown reaches 0, and confirm comes back (T8)', async () => {
    jest.useFakeTimers();
    let attempts = 0;
    await openKeypad({
      '/businesses/b1/visits': () => {
        attempts += 1;
        if (attempts === 1) throw new ApiError('cooldown', 2, undefined, 'bill');
        return visited(progress(3), { receipt: RECEIPT });
      },
    });
    await typeBill('450');
    await fireEvent.press(screen.getByTestId('bill-confirm'));
    expect(await screen.findByText(ro.scan.customer.cooldownBill.replace('{{time}}', '0:02'))).toBeOnTheScreen();
    expect(screen.getByTestId('bill-confirm')).toBeDisabled();

    await act(async () => jest.advanceTimersByTimeAsync(2100));
    expect(screen.queryByText(ro.scan.problem.nothingTitle)).toBeNull();
    expect(screen.queryByText(/0:00/)).toBeNull();
    expect(screen.getByTestId('bill-confirm')).toBeEnabled();

    await fireEvent.press(screen.getByTestId('bill-confirm'));
    expect(await screen.findByText(ro.scan.done.visit)).toBeOnTheScreen();
    expect(apiCalls('/visits')[1].body.idempotencyKey).not.toBe(apiCalls('/visits')[0].body.idempotencyKey);
  });

  test('a server cooldown for the stamps on the keypad sets the stamps to 0 and lets the bill go again', async () => {
    let attempts = 0;
    await openKeypad({
      '/businesses/b1/visits': () => {
        attempts += 1;
        if (attempts === 1) throw new ApiError('cooldown', 80, undefined, 'stamps');
        return visited(progress(2), { receipt: RECEIPT });
      },
    });
    await typeBill('450');
    await fireEvent.press(screen.getByTestId('bill-confirm'));

    expect(await screen.findByText(ro.scan.problem.nothingTitle)).toBeOnTheScreen();
    expect(screen.getByText(ro.scan.problem.cooldownStamps)).toBeOnTheScreen();
    expect(screen.getByTestId('stamp-count')).toHaveTextContent('0');
    expect(button(ro.scan.customer.more)).toBeDisabled();
    expect(screen.getByTestId('bill-confirm')).toBeEnabled();
    expect(apiCalls('/visits')).toHaveLength(1);

    await fireEvent.press(screen.getByTestId('bill-confirm'));
    expect(await screen.findByText(ro.scan.done.visit)).toBeOnTheScreen();
    expect(apiCalls('/visits')[1].body).toMatchObject({ stamps: 0, billMinor: 45_000 });
  });

  test('after a stamp the bill is typed from the result, with no rescan, 0 stamps and a new key (I1, T8)', async () => {
    jest.useFakeTimers();
    mockApi({
      '/businesses/b1/lookup': everything(),
      '/businesses/b1/programs': programs({ points: { enabled: true, percent: 5 } }),
      '/businesses/b1/visits': (init?: Init) => {
        const summary = { stamps: stampsPart(progress(3)), discount: discountPart(3), points: pointsPart(84) };
        return (init?.body as { billMinor?: number }).billMinor
          ? visited(progress(3), { summary, receipt: RECEIPT, cooldownSecondsLeft: 115 })
          : visited(progress(3), { summary });
      },
    });
    await renderApp();
    await fireScan(validQr);
    await fireEvent.press(await screen.findByText(STAMP));
    expect(await screen.findByText(ro.scan.done.stampedOne)).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTimeAsync(500));

    await fireEvent.press(screen.getByTestId('bill-button'));
    expect(await screen.findByTestId('bill-confirm')).toBeOnTheScreen();
    expect(screen.getByTestId('stamp-count')).toHaveTextContent('0');
    expect(screen.getByText(ro.scan.bill.stampCooling.replace('{{time}}', '2:00'))).toBeOnTheScreen();
    await typeBill('450');
    expect(screen.getByTestId('bill-confirm')).toBeEnabled();
    await fireEvent.press(screen.getByTestId('bill-confirm'));

    expect(await screen.findByText(ro.scan.done.visit)).toBeOnTheScreen();
    expect(apiCalls('/lookup')).toHaveLength(1);
    expect(apiCalls('/visits')).toHaveLength(2);
    expect(apiCalls('/visits')[1].body).toMatchObject({ stamps: 0, billMinor: 45_000 });
    expect(apiCalls('/visits')[1].body.idempotencyKey).not.toBe(apiCalls('/visits')[0].body.idempotencyKey);
  });

  test('a bill is not offered when discount and points are off and the customer holds nothing (M2)', async () => {
    mockApi({
      '/businesses/b1/lookup': found({}, { discount: { ...discountPart(0)!, enabled: false, nextLevel: null }, points: pointsPart(0, false) }),
    });
    await renderApp();
    await fireScan(validQr);
    expect(await screen.findByTestId('stamp-button')).toBeOnTheScreen();
    expect(screen.queryByTestId('bill-button')).toBeNull();
  });

  test('until the programmes are read, the default ceiling applies', async () => {
    await openKeypad(
      {},
      everything(),
      (() => {
        throw new ApiError('network');
      }) as unknown as Programs,
    );
    expect(screen.getByText(ro.scan.bill.ceiling.replace('{{max}}', mdl(LIMITS.maxBillMinorDefault)))).toBeOnTheScreen();
    await typeBill('10000,01');
    expect(screen.getByText(ro.scan.bill.overCeiling.replace('{{max}}', mdl(LIMITS.maxBillMinorDefault)))).toBeOnTheScreen();
    expect(screen.getByTestId('bill-confirm')).toBeDisabled();
  });

  test('after a server bill_too_high its ceiling is the one checked and shown', async () => {
    await openKeypad({
      '/businesses/b1/visits': () => {
        throw new ApiError('bill_too_high', undefined, 300_000);
      },
    });
    await typeBill('4500');
    await fireEvent.press(screen.getByTestId('bill-confirm'));
    expect(await screen.findByText(ro.scan.problem.nothingTitle)).toBeOnTheScreen();

    await typeBill('<');
    expect(screen.queryByText(ro.scan.bill.overCeiling.replace('{{max}}', mdl(300_000)))).toBeNull();
    await typeBill('<<<3000,01');
    expect(screen.getByText(ro.scan.bill.overCeiling.replace('{{max}}', mdl(300_000)))).toBeOnTheScreen();
    expect(screen.getByTestId('bill-confirm')).toBeDisabled();
    await typeBill('<<<');
    expect(screen.getByText(ro.scan.bill.ceiling.replace('{{max}}', mdl(300_000)))).toBeOnTheScreen();
    expect(screen.getByTestId('bill-confirm')).toBeEnabled();
    expect(apiCalls('/visits')).toHaveLength(1);
  });

  test('bill_too_high from the server says the ceiling it named', async () => {
    await openKeypad({
      '/businesses/b1/visits': () => {
        throw new ApiError('bill_too_high', undefined, 300_000);
      },
    });
    await typeBill('4500');
    await fireEvent.press(screen.getByTestId('bill-confirm'));

    expect(await screen.findByText(ro.scan.problem.billTooHigh.replace('{{max}}', mdl(300_000)))).toBeOnTheScreen();
    expect(screen.getByText(ro.scan.problem.nothingTitle)).toBeOnTheScreen();
  });

  test('program_off says nothing was recorded and why', async () => {
    mockApi({
      '/businesses/b1/visits': () => {
        throw new ApiError('program_off');
      },
    });
    await renderApp();
    await fireScan(validQr);
    await fireEvent.press(await screen.findByTestId('stamp-button'));

    expect(await screen.findByText(ro.scan.problem.nothingTitle)).toBeOnTheScreen();
    expect(screen.getByText(ro.scan.problem.programOff)).toBeOnTheScreen();
  });

  test('the keypad step reads in English', async () => {
    await setLanguage('en'); // before sign-in, so it is only stored on the device
    await openKeypad({ '/me': { ...me(), user: { ...me().user, locale: 'en' } } }, undefined, undefined, en.staff.mode);
    await typeBill('450');
    expect(screen.getByRole('header', { name: en.scan.bill.title })).toBeOnTheScreen();
    expect(button(en.scan.bill.confirm.replace('{{amount}}', formatMdl(43_650, 'en')))).toBeEnabled();
    expect(screen.getByText(en.scan.bill.earns.replace('{{what}}', '+1 stamp and +21 points'))).toBeOnTheScreen();
  });
});

describe('member code lookup', () => {
  async function openCode(routes: Routes = {}) {
    mockApi(routes);
    await renderApp();
    await fireEvent.press(await screen.findByText(ro.scan.code.open));
    return screen.findByLabelText(ro.scan.code.label);
  }

  test.each([['482177'], ['482-177'], [' 482 177 ']])('lookup by code %p sends the six digits', async (typed) => {
    const field = await openCode();
    // Typing a code takes a while: the camera is let go meanwhile.
    expect(screen.queryByTestId('scanner-camera', { includeHiddenElements: true })).toBeNull();
    expect(field.props.keyboardType).toBe('number-pad');
    // No length cap on the field: a pasted ' 482 177 ' must arrive whole; the digits are cut to six.
    expect(field.props.maxLength).toBeUndefined();
    expect(button(ro.scan.code.submit)).toBeDisabled();

    await fireEvent.changeText(field, typed);
    await press(ro.scan.code.submit);

    expect(await screen.findByText('2/10')).toBeOnTheScreen();
    expect(apiCalls('/lookup')[0].body).toEqual({ code: '482177' });
  });

  test('an unknown code says so and keeps the form', async () => {
    const field = await openCode({
      '/businesses/b1/lookup': () => {
        throw new ApiError('unknown_card');
      },
    });
    await fireEvent.changeText(field, '482177');
    await press(ro.scan.code.submit);

    expect(await screen.findByText(ro.scan.code.notFound)).toBeOnTheScreen();
    expect(screen.getByLabelText(ro.scan.code.label).props.value).toBe('482177');
  });

  test('rate_limited explains the wait in minutes', async () => {
    const field = await openCode({
      '/businesses/b1/lookup': () => {
        throw new ApiError('rate_limited', 1750);
      },
    });
    await fireEvent.changeText(field, '482177');
    await press(ro.scan.code.submit);
    expect(await screen.findByText(ro.scan.code.rateLimited.replace('{{minutes}}', '30'))).toBeOnTheScreen();
  });
});

test('the whole flow reads in Russian', async () => {
  await setLanguage('ru'); // before sign-in, so it is only stored on the device
  mockApi({ '/me': { ...me(), user: { ...me().user, locale: 'ru' } }, '/businesses/b1/visits': () => visited(progress(0, 1), { rewardEarned: true }) });
  await setToken('tok');
  await setMode('staff');
  await renderRouter(
    { _layout: RootLayout, qr: QrScreen, '(auth)/_layout': AuthLayout, '(auth)/phone': PhoneScreen, '(tabs)/_layout': TabsLayout, '(tabs)/index': MyCards, '(tabs)/rewards': RewardsScreen, '(tabs)/profile': ProfileScreen, staff: StaffScreen },
    { initialUrl: '/staff' },
  );

  expect(await screen.findByText(ru.staff.mode)).toBeOnTheScreen();
  expect(await screen.findByText(ru.scan.code.open)).toBeOnTheScreen();
  await fireScan(validQr);
  expect(await screen.findByText(ru.scan.customer.another)).toBeOnTheScreen();
  await press(ru.scan.customer.stamp);
  expect(await screen.findByText(ru.scan.done.stampedOne)).toBeOnTheScreen();
  expect(screen.getByText(ru.scan.done.rewardEarned)).toBeOnTheScreen();
  expect(screen.getByText(ru.scan.customer.redeem)).toBeOnTheScreen();
});

test('the raised QR button sits between My cards and Rewards and opens /qr, for staff too', async () => {
  mockApi({});
  await renderApp('/', 'customer');

  // A button beside the tabs, not a tab: the bar has exactly three tabs, My cards, Rewards, Profile.
  const tabTitles = screen
    .getAllByRole('button')
    .filter((b) => typeof b.props.accessibilityState?.selected === 'boolean')
    .map((b) => (b.props.accessibilityLabel as string).split(',')[0]);
  expect(tabTitles).toEqual([ro.tabs.cards, ro.tabs.rewards, ro.tabs.profile]);
  // Its gap opens right after the first of the three tabs: a third of the way along the bar.
  const qrStyle = StyleSheet.flatten(screen.getByTestId('tab-qr').props.style);
  expect(qrStyle.left).toBe(`${(1 / 3) * 100}%`);

  await fireEvent.press(screen.getByTestId('tab-qr'));

  expect(await screen.findByTestId('full-qr')).toBeOnTheScreen();
  expect(screen.getByTestId('full-qr').props.value).toBe(me().user.qr);
  expect(screen).toHavePathname('/qr');
});
