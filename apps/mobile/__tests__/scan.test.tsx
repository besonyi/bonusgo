// Kept outside app/: Expo Router treats every file under app/ as a route.
import { LIMITS, type Lookup, type MeResponse, type Progress } from '@bonusgo/shared';
import * as Camera from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert, AppState, Linking, type AppStateStatus } from 'react-native';
import { api, ApiError } from '@/api/client';
import { setMode, setToken, type AppMode } from '@/api/credentials';
import { i18n, setLanguage } from '@/i18n';
import ro from '@/i18n/ro.json';
import ru from '@/i18n/ru.json';
import * as RootLayout from '../app/_layout';
import * as AuthLayout from '../app/(auth)/_layout';
import PhoneScreen from '../app/(auth)/phone';
import TabsLayout from '../app/(tabs)/_layout';
import MyCards from '../app/(tabs)/index';
import ProfileScreen from '../app/(tabs)/profile';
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
const found = (overrides: Partial<Lookup> = {}): Lookup => ({
  customer: { id: 'u1', firstName: 'Ana', phoneTail: '456' },
  progress: progress(2),
  summary: { stamps: null, discount: null, points: null },
  cooldownSecondsLeft: 0,
  ...overrides,
});
const done = (p: Progress, eventId = 'e1') => ({ eventId, progress: p, undoUntil: new Date(Date.now() + 600_000).toISOString() });

type Init = { method?: string; body?: unknown; timeoutMs?: number };
type Call = { path: string; body: Record<string, unknown> };
type Routes = Record<string, unknown | ((init?: Init) => unknown)>;
let calls: Call[] = [];
const apiCalls = (suffix: string) => calls.filter((call) => call.path.endsWith(suffix));

/** Answers by path; a function value is called (it may throw or return a promise). Every call is recorded. */
function mockApi(routes: Routes) {
  calls = [];
  const answers: Routes = { '/me': me(), '/me/shop-cards': [], '/businesses/b1/lookup': found(), ...routes };
  apiMock.mockImplementation(async (path, init) => {
    calls.push({ path, body: (init?.body ?? {}) as Record<string, unknown> });
    if (!(path in answers)) throw new Error(`unexpected call ${init?.method ?? 'GET'} ${path}`);
    const answer = answers[path];
    return typeof answer === 'function' ? answer(init) : answer;
  });
  return answers;
}

/** Signed in on this phone; staff mode unless the customer side is asked for. */
async function renderApp(initialUrl = '/staff', mode: AppMode = 'staff') {
  await setToken('tok');
  await setMode(mode);
  const result = await renderRouter(
    {
      _layout: RootLayout,
      '(auth)/_layout': AuthLayout,
      '(auth)/phone': PhoneScreen,
      '(tabs)/_layout': TabsLayout,
      '(tabs)/index': MyCards,
      '(tabs)/profile': ProfileScreen,
      qr: QrScreen,
      staff: StaffScreen,
    },
    { initialUrl },
  );
  if (mode === 'staff') await screen.findByText(ro.staff.mode);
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
    const titles = [ro.tabs.cards, ro.tabs.profile];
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
    mockApi({ '/me': me([business(1), business(2, 2)]), '/businesses/b2/lookup': found(), '/businesses/b2/stamps': () => done(progress(3)) });
    await renderApp();

    expect(await screen.findByText(ro.scan.place.title)).toBeOnTheScreen();
    expect(screen.queryByTestId('scanner-camera')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Cafeneaua 2, Strada 2, nr. 2'));

    expect(await screen.findByTestId('scanner-camera')).toBeOnTheScreen();
    expect(screen.getByText('Cafeneaua 2')).toBeOnTheScreen();
    await fireScan(validQr);
    await press('+1');
    expect(await screen.findByText(ro.scan.done.stampedOne)).toBeOnTheScreen();
    expect(apiCalls('/b2/stamps')[0].body).toMatchObject({ locationId: 'l21' });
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
    mockApi({ '/businesses/b1/stamps': () => done(progress(3)) });
    await renderApp();

    await fireScan(validQr);
    await fireEvent.press(await screen.findByText('+1'));

    expect(apiCalls('/lookup')[0].body).toEqual({ qr: validQr });
    expect(apiCalls('/stamps')).toHaveLength(1);
    expect(apiCalls('/stamps')[0].body).toMatchObject({ amount: 1, customerId: 'u1', locationId: 'l1' });
    expect(apiCalls('/stamps')[0].body.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(await screen.findByText('3/10')).toBeTruthy();
    expect(screen.getByText(ro.scan.done.stampedOne)).toBeOnTheScreen();
    expect(screen.getByText('Ana')).toBeOnTheScreen();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Success);
  });

  test('a second tap while the first is being sent does not send a second request', async () => {
    let answer: (value: unknown) => void = () => {};
    mockApi({ '/businesses/b1/stamps': () => new Promise((resolve) => (answer = resolve)) });
    await renderApp();
    await fireScan(validQr);

    await fireEvent.press(await screen.findByText('+1'));
    await waitFor(() => expect(stampButton()).toBeDisabled());
    expect(stampButton()).toBeBusy();
    await fireEvent.press(stampButton());
    expect(button(ro.scan.customer.another)).toBeDisabled();
    expect(screen.getByLabelText('+3')).toBeDisabled();

    await act(async () => answer(done(progress(3))));
    expect(await screen.findByText('3/10')).toBeOnTheScreen();
    expect(apiCalls('/stamps')).toHaveLength(1);
  });

  test('a code that is not a BonusGo code shows "unknown" without asking the server, and the scanner keeps working', async () => {
    mockApi({ '/businesses/b1/stamps': () => done(progress(3)) });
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
    await fireEvent.press(await screen.findByLabelText(ro.scan.camera.torchOn));
    expect(camera().props.enableTorch).toBe(true);

    await act(async () => emitAppState('background'));
    expect(screen.queryByTestId('scanner-camera', { includeHiddenElements: true })).toBeNull();
    await act(async () => emitAppState('active'));
    expect(await screen.findByTestId('scanner-camera')).toBeOnTheScreen();
    expect(camera().props.barcodeScannerSettings).toEqual({ barcodeTypes: ['qr'] });
  });
});

describe('the customer panel', () => {
  test('+3 needs Confirm', async () => {
    mockApi({ '/businesses/b1/stamps': () => done(progress(5)) });
    await renderApp();
    await fireScan(validQr);

    await fireEvent.press(await screen.findByLabelText('+3'));
    expect(apiCalls('/stamps')).toHaveLength(0);
    expect(screen.getByLabelText('+3')).toBeChecked();
    expect(screen.queryByText('+1')).toBeNull();

    await press(ro.scan.customer.confirm.replace('{{amount}}', '3'));
    expect(await screen.findByText('5/10')).toBeOnTheScreen();
    expect(apiCalls('/stamps')).toHaveLength(1);
    expect(apiCalls('/stamps')[0].body).toMatchObject({ amount: 3 });
    expect(screen.getByText(ro.scan.done.stampedMany.replace('{{amount}}', '3'))).toBeOnTheScreen();
  });

  test('tapping the picked amount again goes back to +1', async () => {
    mockApi({});
    await renderApp();
    await fireScan(validQr);

    await fireEvent.press(await screen.findByLabelText('+5'));
    await fireEvent.press(screen.getByLabelText('+5'));

    expect(screen.getByText('+1')).toBeOnTheScreen();
    expect(screen.getAllByRole('radio').map((chip) => chip.props.accessibilityLabel)).toEqual(['+2', '+3', '+4', '+5']);
  });

  test('a customer without a first name gets a neutral placeholder; ready rewards show as a count', async () => {
    mockApi({ '/businesses/b1/lookup': found({ customer: { id: 'u1', firstName: null, phoneTail: '456' }, progress: progress(19, 12, 20) }) });
    await renderApp();

    await fireScan(validQr);

    expect(await screen.findByText(ro.scan.customer.noName)).toBeOnTheScreen();
    expect(screen.getByText('19/20')).toBeOnTheScreen();
    expect(screen.getByText(ro.cards.rewardsReady.replace('{{count}}', '12'))).toBeOnTheScreen();
    expect(screen.getAllByTestId('stamp-holes-row', { includeHiddenElements: true })).toHaveLength(2);
    expect(screen.getByTestId('customer-card').props.accessibilityLabel).toBe(
      `Client, 19 din 20 ștampile. ${ro.cards.rewardsReady.replace('{{count}}', '12')}`,
    );
  });

  test('a business without a stamp programme shows the customer with no stamp section', async () => {
    mockApi({ '/businesses/b1/lookup': found({ progress: null }) });
    await renderApp();

    await fireScan(validQr);

    expect(await screen.findByText('Ana')).toBeOnTheScreen();
    expect(screen.queryByTestId('stamp-button')).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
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
      '/businesses/b1/stamps': () => done(progress(2, 1)),
    });
    await renderApp();
    await fireScan(validQr);

    expect(await screen.findByText(ro.scan.customer.cooldown.replace('{{time}}', '0:03'))).toBeOnTheScreen();
    expect(stampButton()).toBeDisabled();
    expect(screen.getByLabelText('+2')).toBeDisabled();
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
      '/businesses/b1/stamps': () => {
        throw new ApiError('cooldown', 95);
      },
    });
    await renderApp();
    await fireScan(validQr);

    await fireEvent.press(await screen.findByText('+1'));

    expect(await screen.findByText(ro.scan.customer.cooldown.replace('{{time}}', '1:35'))).toBeOnTheScreen();
    expect(stampButton()).toBeDisabled();
    expect(screen.queryByText(ro.scan.problem.nothingTitle)).toBeNull();
  });
});

describe('when the answer does not come', () => {
  test('Try again after a network error reuses the idempotency key', async () => {
    let attempts = 0;
    mockApi({
      '/businesses/b1/stamps': () => {
        attempts += 1;
        if (attempts === 1) throw new ApiError('network');
        return done(progress(3));
      },
    });
    await renderApp();
    await fireScan(validQr);

    await fireEvent.press(await screen.findByText('+1'));
    expect(await screen.findByText(ro.scan.problem.unsureTitle)).toBeOnTheScreen();
    expect(screen.getByText(ro.scan.problem.unsureBody)).toBeOnTheScreen();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Error);
    // Until the answer is known there is one thing to do: no fresh +1 that could stamp twice.
    expect(screen.queryByText('+1')).toBeNull();
    expect(screen.queryByLabelText('+2')).toBeNull();

    await press(ro.common.retry);
    expect(await screen.findByText('3/10')).toBeOnTheScreen();

    expect(apiCalls('/stamps')).toHaveLength(2);
    expect(apiCalls('/stamps')[1].body.idempotencyKey).toBe(apiCalls('/stamps')[0].body.idempotencyKey);
    expect(apiCalls('/stamps')[1].body).toEqual(apiCalls('/stamps')[0].body);
    expect(screen.queryByText(ro.scan.problem.unsureTitle)).toBeNull();
  });

  test('a new tap after a refusal gets a new key', async () => {
    let attempts = 0;
    mockApi({
      '/businesses/b1/stamps': () => {
        attempts += 1;
        if (attempts === 1) throw new ApiError('validation');
        return done(progress(3));
      },
    });
    await renderApp();
    await fireScan(validQr);

    await fireEvent.press(await screen.findByText('+1'));
    expect(await screen.findByText(ro.scan.problem.nothingTitle)).toBeOnTheScreen();
    expect(screen.getByText(ro.errors.validation)).toBeOnTheScreen();
    expect(screen.queryByText(ro.common.retry)).toBeNull();

    await press('+1');
    expect(await screen.findByText('3/10')).toBeOnTheScreen();
    expect(apiCalls('/stamps')[1].body.idempotencyKey).not.toBe(apiCalls('/stamps')[0].body.idempotencyKey);
  });

  test('after 8 seconds without an answer the screen says it is still trying', async () => {
    jest.useFakeTimers();
    let answer: (value: unknown) => void = () => {};
    mockApi({ '/businesses/b1/stamps': () => new Promise((resolve) => (answer = resolve)) });
    await renderApp();
    await fireScan(validQr);
    await fireEvent.press(await screen.findByText('+1'));

    await act(async () => jest.advanceTimersByTimeAsync(7900));
    expect(screen.queryByText(ro.scan.customer.slow)).toBeNull();
    await act(async () => jest.advanceTimersByTimeAsync(200));
    expect(screen.getByText(ro.scan.customer.slow)).toBeOnTheScreen();
    expect(apiMock.mock.calls.find(([path]) => path.endsWith('/stamps'))?.[1]).toMatchObject({ timeoutMs: 20000 });

    await act(async () => answer(done(progress(3))));
    expect(await screen.findByText('3/10')).toBeOnTheScreen();
    expect(screen.queryByText(ro.scan.customer.slow)).toBeNull();
  });
});

describe('the result', () => {
  /** A result ignores taps for a moment (see "a double tap"); tests that act on it wait that out. */
  const afterGuard = () => act(async () => jest.advanceTimersByTimeAsync(500));

  async function stampOnce(routes: Routes, lookup = found()) {
    jest.useFakeTimers();
    mockApi({ '/businesses/b1/lookup': lookup, '/businesses/b1/stamps': () => done(progress(3)), ...routes });
    await renderApp();
    await fireScan(validQr);
    await fireEvent.press(await screen.findByText('+1'));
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
    await press(ro.scan.done.undoStamp);
    await act(async () => jest.advanceTimersByTimeAsync(5000));
    expect(button(ro.scan.done.undoStamp)).toBeBusy();
    expect(button(ro.scan.done.next)).toBeDisabled();

    await act(async () => answer({ progress: progress(2) }));
    expect(await screen.findByText(ro.scan.done.undone)).toBeOnTheScreen();
    expect(screen.getByText('2/10')).toBeOnTheScreen();
  });

  test('a double tap meant for +1 does nothing to the result: it is not dismissed, redeemed or undone', async () => {
    await stampOnce({ '/businesses/b1/stamps': () => done(progress(3, 1)) });

    await press(ro.scan.done.next);
    await press(ro.scan.customer.redeem);
    await press(ro.scan.done.undoStamp);

    expect(screen.getByText('3/10')).toBeOnTheScreen();
    expect(apiCalls('/redemptions')).toHaveLength(0);
    expect(apiCalls('/undo')).toHaveLength(0);

    await afterGuard();
    await press(ro.scan.done.next);
    expect(screen.queryByText('3/10')).toBeNull();
  });

  test('Undo takes the stamp back and is not offered twice', async () => {
    await stampOnce({ '/businesses/b1/events/e1/undo': { progress: progress(2) } });
    await afterGuard();

    await press(ro.scan.done.undoStamp);

    expect(await screen.findByText(ro.scan.done.undone)).toBeOnTheScreen();
    expect(screen.getByText('2/10')).toBeOnTheScreen();
    expect(apiCalls('/events/e1/undo')).toHaveLength(1);
    expect(screen.queryByText(ro.scan.done.undoStamp)).toBeNull();
  });

  test('Undo goes away when the window ends', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-14T10:00:00Z'));
    await stampOnce({});
    await fireEvent(screen.getByTestId('customer-card'), 'touchStart');
    expect(screen.getByText(ro.scan.done.undoStamp)).toBeOnTheScreen();

    await act(async () => jest.advanceTimersByTimeAsync(LIMITS.undoWindowSeconds * 1000 - 1000));
    expect(screen.getByText(ro.scan.done.undoStamp)).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTimeAsync(1500));
    expect(screen.queryByText(ro.scan.done.undoStamp)).toBeNull();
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

      await press(ro.scan.done.undoStamp);

      expect(await screen.findByText(ro.scan.problem.undoRefusedTitle)).toBeOnTheScreen();
      expect(screen.getByText(ro.scan.problem.undoRefusedBody)).toBeOnTheScreen();
      expect(screen.getByText('3/10')).toBeOnTheScreen();
      expect(screen.queryByText(ro.scan.done.undoStamp)).toBeNull();
      // A failure stays until the staff member has seen it.
      await act(async () => jest.advanceTimersByTimeAsync(20000));
      expect(screen.getByText(ro.scan.problem.undoRefusedTitle)).toBeOnTheScreen();
    },
  );

  test('a stamp that fills the card shows the reward as ready, with Redeem', async () => {
    await stampOnce(
      { '/businesses/b1/stamps': () => done(progress(0, 1)), '/businesses/b1/redemptions': () => done(progress(0, 0), 'e2') },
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
    expect(screen.getByText('+1')).toBeOnTheScreen();
  });
});

describe('losing access while the app is open', () => {
  test.each(['forbidden', 'business_not_approved'] as const)('%s refreshes the session', async (code) => {
    mockApi({
      '/me': me([business(1), business(2)]),
      '/businesses/b1/stamps': () => {
        throw new ApiError(code);
      },
    });
    await renderApp();
    await fireEvent.press(await screen.findByLabelText('Cafeneaua 1, Strada 1, nr. 1'));
    await fireScan(validQr);
    const before = apiCalls('/me').length;

    await fireEvent.press(await screen.findByText('+1'));

    // Still staff somewhere: the scanner stays, the message shows on the scanner and nothing was stamped.
    expect(await screen.findByText(ro.errors[code])).toBeOnTheScreen();
    expect(apiCalls('/me')).toHaveLength(before + 1);
    expect(screen.queryByText('2/10')).toBeNull();
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  test('when the membership is gone the scanner goes and the user is told why', async () => {
    const answers = mockApi({
      '/businesses/b1/stamps': () => {
        throw new ApiError('forbidden');
      },
    });
    await renderApp();
    await fireScan(validQr);
    answers['/me'] = me([]);

    await fireEvent.press(await screen.findByText('+1'));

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
    await fireEvent.press(await screen.findByText(ro.scan.phone.open));
    return screen.findByLabelText(ro.scan.phone.label);
  }

  test('finds the customer by a number in any form and shows the same panel', async () => {
    jest.useFakeTimers();
    mockApi({ '/businesses/b1/stamps': () => done(progress(3)) });
    await renderApp();
    await fireEvent.press(await screen.findByText(ro.scan.phone.open));
    // Typing takes a while: the camera is let go meanwhile.
    expect(screen.queryByTestId('scanner-camera', { includeHiddenElements: true })).toBeNull();
    const field = await screen.findByLabelText(ro.scan.phone.label);
    expect(field.props.keyboardType).toBe('phone-pad');

    await fireEvent.changeText(field, ' 069 123 456 ');
    await press(ro.scan.phone.submit);

    expect(await screen.findByText('2/10')).toBeOnTheScreen();
    expect(apiCalls('/lookup')[0].body).toEqual({ phone: '069 123 456' });
    await press('+1');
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
    await press(ro.scan.phone.back);
    expect(await screen.findByText(ro.scan.permission.deniedTitle)).toBeOnTheScreen();
  });
});

test('the whole flow reads in Russian', async () => {
  await setLanguage('ru'); // before sign-in, so it is only stored on the device
  mockApi({ '/me': { ...me(), user: { ...me().user, locale: 'ru' } }, '/businesses/b1/stamps': () => done(progress(0, 1)) });
  await setToken('tok');
  await setMode('staff');
  await renderRouter(
    { _layout: RootLayout, qr: QrScreen, '(auth)/_layout': AuthLayout, '(auth)/phone': PhoneScreen, '(tabs)/_layout': TabsLayout, '(tabs)/index': MyCards, '(tabs)/profile': ProfileScreen, staff: StaffScreen },
    { initialUrl: '/staff' },
  );

  expect(await screen.findByText(ru.staff.mode)).toBeOnTheScreen();
  expect(await screen.findByText(ru.scan.phone.open)).toBeOnTheScreen();
  await fireScan(validQr);
  expect(await screen.findByText(ru.scan.customer.another)).toBeOnTheScreen();
  await press('+1');
  expect(await screen.findByText(ru.scan.done.stampedOne)).toBeOnTheScreen();
  expect(screen.getByText(ru.scan.done.rewardEarned)).toBeOnTheScreen();
  expect(screen.getByText(ru.scan.customer.redeem)).toBeOnTheScreen();
});

test('on the customer side the round QR button sits between the two tabs and opens the code, for staff too', async () => {
  mockApi({});
  await renderApp('/', 'customer');

  // A button beside the tabs, not a tab: the bar has exactly the two tabs.
  const tabTitles = screen
    .getAllByRole('button')
    .filter((b) => typeof b.props.accessibilityState?.selected === 'boolean')
    .map((b) => (b.props.accessibilityLabel as string).split(',')[0]);
  expect(tabTitles).toEqual([ro.tabs.cards, ro.tabs.profile]);

  await fireEvent.press(screen.getByTestId('tab-qr'));

  expect(await screen.findByTestId('full-qr')).toBeOnTheScreen();
  expect(screen.getByTestId('full-qr').props.value).toBe(me().user.qr);
  expect(screen).toHavePathname('/qr');
});
