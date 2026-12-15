// Kept outside app/: Expo Router treats every file under app/ as a route.
import type { MeResponse } from '@bonusgo/shared';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { api, ApiError } from '@/api/client';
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
import RewardsScreen from '../app/(tabs)/rewards';
import QrScreen from '../app/qr';
import StaffScreen from '../app/staff';

jest.mock('@/api/client', () => ({ ...jest.requireActual('@/api/client'), api: jest.fn() }));
const apiMock = jest.mocked(api);

type Call = { path: string; method: string; body?: unknown };

function me(firstName: string | null): MeResponse {
  return {
    user: { id: 'u1', phone: '+37369123456', firstName, birthday: null, locale: 'ro', qr: 'bg1:abc', memberCode: '' },
    memberships: [],
    isPlatformAdmin: false,
  };
}

/** A fake API: a new user whose correct code is 123456. Records every call. */
function fakeApi(): Call[] {
  const calls: Call[] = [];
  let firstName: string | null = null;
  apiMock.mockImplementation(async (path, init) => {
    const call = { path, method: init?.method ?? 'GET', body: init?.body };
    calls.push(call);
    if (path === '/auth/request-code') return undefined;
    if (path === '/auth/verify') {
      if ((init?.body as { code: string }).code === '123456') return { token: 'tok', isNewUser: true };
      throw new ApiError('code_invalid');
    }
    if (path === '/me' && call.method === 'PATCH') {
      firstName = (init?.body as { firstName?: string }).firstName ?? firstName;
      return me(firstName);
    }
    if (path === '/me') return me(firstName);
    if (path === '/me/shop-cards') return [];
    throw new Error(`unexpected call ${call.method} ${path}`);
  });
  return calls;
}

function renderApp() {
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
      staff: StaffScreen,
    },
    { initialUrl: '/' },
  );
}

async function enterPhone(phone: string) {
  await fireEvent.changeText(await screen.findByLabelText(ro.phone.label), phone);
  await fireEvent.press(screen.getByRole('button', { name: ro.phone.continue }));
}

beforeEach(() => apiMock.mockReset());

test('phone → code → name → signed in', async () => {
  const calls = fakeApi();
  await renderApp();

  await enterPhone('069123456');
  await fireEvent.changeText(await screen.findByLabelText(ro.code.label), '123456');
  await fireEvent.changeText(await screen.findByLabelText(ro.name.firstName), 'Ion');
  await fireEvent.press(screen.getByRole('button', { name: ro.name.save }));

  expect(await screen.findByText(ro.cards.empty)).toBeOnTheScreen();
  expect(screen.getByText('Ion')).toBeOnTheScreen();
  expect(screen).toHavePathname('/');
  expect(calls.filter((c) => c.path !== '/me/shop-cards')).toEqual([
    { path: '/auth/request-code', method: 'POST', body: { phone: '069123456', locale: 'ro' } },
    { path: '/auth/verify', method: 'POST', body: { phone: '069123456', code: '123456', client: 'app' } },
    { path: '/me', method: 'GET', body: undefined },
    { path: '/me', method: 'PATCH', body: { firstName: 'Ion' } },
    // The name screen saves, then the session reloads the profile through refresh().
    { path: '/me', method: 'GET', body: undefined },
  ]);
});

test('shows the translated error for a wrong code', async () => {
  fakeApi();
  await renderApp();

  await enterPhone('069123456');
  await fireEvent.changeText(await screen.findByLabelText(ro.code.label), '000000');

  expect(await screen.findByText(ro.errors.code_invalid)).toBeOnTheScreen();
  expect(screen).toHavePathname('/code');
});

test('switching to RU changes the labels', async () => {
  fakeApi();
  await renderApp();
  expect(await screen.findByRole('button', { name: ro.phone.continue })).toBeOnTheScreen();

  // The spoken name starts with the visible text, so "tap RU" works with voice control.
  await fireEvent.press(screen.getByRole('radio', { name: `${ru.language.ruShort}, ${ru.language.ruName}` }));

  expect(await screen.findByRole('button', { name: ru.phone.continue })).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: ro.phone.continue })).toBeNull();
});

test('an empty phone is not sent', async () => {
  const calls = fakeApi();
  await renderApp();

  await fireEvent.press(await screen.findByRole('button', { name: ro.phone.continue }));

  expect(await screen.findByText(ro.phone.empty)).toBeOnTheScreen();
  expect(calls).toEqual([]);
});

test('rate_limited on the phone screen shows the wait in seconds', async () => {
  fakeApi();
  apiMock.mockRejectedValueOnce(new ApiError('rate_limited', 42));
  await renderApp();

  await enterPhone('069123456');

  expect(await screen.findByText(ro.errors.rate_limited)).toBeOnTheScreen();
  expect(screen.getByText(ro.phone.retryAfter.replace('{{seconds}}', '42'))).toBeOnTheScreen();
});

test('the code is verified once even if the field changes while the request is in flight', async () => {
  const calls = fakeApi();
  let release: () => void = () => {};
  const inner = apiMock.getMockImplementation()!;
  apiMock.mockImplementation(async (path, init) => {
    if (path === '/auth/verify') await new Promise<void>((resolve) => (release = resolve));
    return inner(path, init);
  });
  await renderApp();

  await enterPhone('069123456');
  const field = await screen.findByLabelText(ro.code.label);
  await fireEvent.changeText(field, '123456');
  await fireEvent.changeText(field, '12345');
  await fireEvent.changeText(field, '123456');
  release();

  expect(await screen.findByLabelText(ro.name.firstName)).toBeOnTheScreen();
  expect(calls.filter((c) => c.path === '/auth/verify')).toHaveLength(1);
});

test('an incomplete birthday shows an error and is not sent', async () => {
  const calls = fakeApi();
  await renderApp();

  await enterPhone('069123456');
  await fireEvent.changeText(await screen.findByLabelText(ro.code.label), '123456');
  await fireEvent.changeText(await screen.findByLabelText(ro.name.firstName), 'Ion');
  await fireEvent.changeText(screen.getByLabelText(ro.name.day), '31');
  await fireEvent.changeText(screen.getByLabelText(ro.name.month), '2');
  await fireEvent.changeText(screen.getByLabelText(ro.name.year), '1990');
  await fireEvent.press(screen.getByRole('button', { name: ro.name.save }));

  expect(await screen.findByText(ro.name.birthdayInvalid)).toBeOnTheScreen();
  expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
});

test('pressing continue twice quickly sends one code request', async () => {
  fakeApi();
  let requests = 0;
  const releases: (() => void)[] = [];
  const inner = apiMock.getMockImplementation()!;
  apiMock.mockImplementation(async (path, init) => {
    if (path === '/auth/request-code') {
      requests += 1;
      await new Promise<void>((resolve) => releases.push(resolve));
    }
    return inner(path, init);
  });
  await renderApp();

  await fireEvent.changeText(await screen.findByLabelText(ro.phone.label), '069123456');
  const field = screen.getByLabelText(ro.phone.label);
  await fireEvent(field, 'submitEditing');
  await fireEvent(field, 'submitEditing');
  releases.forEach((release) => release());

  expect(await screen.findByLabelText(ro.code.label)).toBeOnTheScreen();
  expect(requests).toBe(1);
});

test('a network error on the code screen keeps the typed code', async () => {
  fakeApi();
  await renderApp();

  await enterPhone('069123456');
  apiMock.mockRejectedValueOnce(new ApiError('network'));
  const field = await screen.findByLabelText(ro.code.label);
  await fireEvent.changeText(field, '123456');

  expect(await screen.findByText(ro.errors.network)).toBeOnTheScreen();
  expect(screen.getByLabelText(ro.code.label).props.value).toBe('123456');

  await fireEvent.press(screen.getByRole('button', { name: ro.common.retry }));
  expect(await screen.findByLabelText(ro.name.firstName)).toBeOnTheScreen();
});

test('a wrong code clears the field for the next try', async () => {
  fakeApi();
  await renderApp();

  await enterPhone('069123456');
  await fireEvent.changeText(await screen.findByLabelText(ro.code.label), '000000');

  expect(await screen.findByText(ro.errors.code_invalid)).toBeOnTheScreen();
  expect(screen.getByLabelText(ro.code.label).props.value).toBe('');
});

test('the six-digit field caps font scaling so six digits fit at 320 dp', async () => {
  fakeApi();
  await renderApp();

  await enterPhone('069123456');
  const field = await screen.findByLabelText(ro.code.label);

  expect(field.props.maxFontSizeMultiplier).toBeGreaterThan(0);
  expect(field.props.maxFontSizeMultiplier).toBeLessThanOrEqual(1.4);
});

test('a verify answer without a token is an error, not a sign-in', async () => {
  const calls = fakeApi();
  await renderApp();

  await enterPhone('069123456');
  apiMock.mockImplementationOnce(async (path, init) => {
    calls.push({ path, method: init?.method ?? 'GET', body: init?.body });
    return { isNewUser: true };
  });
  await fireEvent.changeText(await screen.findByLabelText(ro.code.label), '123456');

  expect(await screen.findByText(ro.errors.generic)).toBeOnTheScreen();
  expect(screen).toHavePathname('/code');
  expect(calls.map((c) => c.path)).toEqual(['/auth/request-code', '/auth/verify']);
});

test('choosing Casier signs in the same way and opens staff mode, not the cards', async () => {
  const calls = fakeApi();
  await renderApp();

  await fireEvent.press(await screen.findByRole('radio', { name: ro.phone.role.staff }));
  expect(await screen.findByRole('header', { name: ro.phone.staff.title })).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText(ro.phone.label), '069123456');
  await fireEvent.press(screen.getByRole('button', { name: ro.phone.staff.continue }));
  await fireEvent.changeText(await screen.findByLabelText(ro.code.label), '123456');
  await fireEvent.changeText(await screen.findByLabelText(ro.name.firstName), 'Ion');
  await fireEvent.press(screen.getByRole('button', { name: ro.name.save }));

  // This number is not staff anywhere yet: staff mode says so instead of showing the cards.
  expect(await screen.findByText(ro.staff.mode)).toBeOnTheScreen();
  expect(screen.getByText(ro.staff.notAdded.title.replace('{{phone}}', '+37369123456'))).toBeOnTheScreen();
  expect(screen).toHavePathname('/staff');
  expect(calls.some((c) => c.path === '/me/shop-cards')).toBe(false);
});

test('sign-in shows the art, the language switch and the role switch, and the art is hidden from screen readers', async () => {
  fakeApi();
  await renderApp();

  expect(await screen.findByRole('radio', { name: `${ro.language.roShort}, ${ro.language.roName}` })).toBeChecked();
  expect(screen.getByRole('radio', { name: `${ro.language.enShort}, ${ro.language.enName}` })).not.toBeChecked();
  expect(screen.getByRole('radio', { name: ro.phone.role.customer })).toBeChecked();
  expect(screen.getByRole('radio', { name: ro.phone.role.staff })).not.toBeChecked();
  // Drawn, but decoration only: a screen reader skips it.
  const art = screen.getByTestId('login-art-customer', { includeHiddenElements: true });
  expect(art).toBeOnTheScreen();
  expect(screen.queryByTestId('login-art-customer')).toBeNull();
  expect(art.props.accessibilityElementsHidden).toBe(true);
  expect(art.props.importantForAccessibility).toBe('no-hide-descendants');
});

test('the staff role swaps the art and the copy', async () => {
  fakeApi();
  await renderApp();

  await fireEvent.press(await screen.findByRole('radio', { name: ro.phone.role.staff }));

  expect(await screen.findByRole('header', { name: ro.phone.staff.title })).toBeOnTheScreen();
  expect(screen.getByText(ro.phone.staff.subtitle)).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: ro.phone.staff.continue })).toBeOnTheScreen();
  expect(screen.getByTestId('login-art-staff', { includeHiddenElements: true })).toBeOnTheScreen();
  expect(screen.queryByTestId('login-art-customer', { includeHiddenElements: true })).toBeNull();
  // The staff art carries the "Mod casier" badge, as decoration; the copy says it in words.
  expect(screen.queryByRole('header', { name: ro.phone.title })).toBeNull();
});
