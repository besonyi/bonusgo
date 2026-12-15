import type { MeResponse } from '@bonusgo/shared';
import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { api, ApiError, setUnauthorizedHandler } from '@/api/client';
import { getMode, getToken, setToken } from '@/api/credentials';
import { i18n, initLanguage, setLanguage } from '@/i18n';
import { SessionProvider, useSession, type Session } from './session';

jest.mock('@/api/client', () => ({ ...jest.requireActual('@/api/client'), api: jest.fn() }));
const apiMock = jest.mocked(api);

const me = (firstName: string | null): MeResponse => ({
  user: { id: 'u1', phone: '+37369123456', firstName, birthday: null, locale: 'ro', qr: 'bg1:abc', memberCode: '' },
  memberships: [],
  isPlatformAdmin: false,
});

let session: Session;
function Probe() {
  session = useSession();
  return <Text>{`${session.status}|${session.me?.user.firstName ?? '-'}|${session.startupError ?? '-'}`}</Text>;
}

async function renderSession() {
  await render(
    <SessionProvider>
      <Probe />
    </SessionProvider>,
  );
}

beforeEach(() => {
  apiMock.mockReset();
  setUnauthorizedHandler(null);
});

test('without a stored token the user is signed out and /me is not called', async () => {
  await renderSession();

  expect(await screen.findByText('signedOut|-|-')).toBeOnTheScreen();
  expect(apiMock).not.toHaveBeenCalled();
});

test('with a stored token it loads /me: no first name means needsName', async () => {
  await setToken('tok');
  apiMock.mockResolvedValue(me(null));
  await renderSession();

  expect(await screen.findByText('needsName|-|-')).toBeOnTheScreen();
  expect(apiMock).toHaveBeenCalledWith('/me');
});

test('a network failure at start keeps the user signed in with a retry state', async () => {
  await setToken('tok');
  apiMock.mockRejectedValueOnce(new ApiError('network'));
  await renderSession();

  expect(await screen.findByText('loading|-|network')).toBeOnTheScreen();
  expect(await getToken()).toBe('tok');

  apiMock.mockResolvedValueOnce(me('Ion'));
  await act(() => session.refresh());

  expect(await screen.findByText('signedIn|Ion|-')).toBeOnTheScreen();
});

test('a 401 from any call signs the user out', async () => {
  await setToken('tok');
  apiMock.mockResolvedValue(me('Ion'));
  await renderSession();
  expect(await screen.findByText('signedIn|Ion|-')).toBeOnTheScreen();

  // The real client calls the unauthorized handler on a 401; the session registers it.
  const real = jest.requireActual<typeof import('@/api/client')>('@/api/client');
  globalThis.fetch = jest.fn(async () => ({ status: 401, ok: false, text: async () => '{"error":"unauthenticated"}' })) as never;
  await act(() => real.api('/me/shop-cards').catch(() => undefined));

  expect(await screen.findByText('signedOut|-|-')).toBeOnTheScreen();
  expect(await getToken()).toBeNull();
});

test('signIn stores the token and loads the profile; signOut clears it', async () => {
  apiMock.mockResolvedValue(me('Ion'));
  await renderSession();
  await screen.findByText('signedOut|-|-');

  await act(() => session.signIn('new-token'));
  expect(await screen.findByText('signedIn|Ion|-')).toBeOnTheScreen();
  expect(await getToken()).toBe('new-token');

  await act(() => session.signOut());
  expect(await screen.findByText('signedOut|-|-')).toBeOnTheScreen();
  expect(await getToken()).toBeNull();
});

test('after sign-in a language chosen on this device is saved to the profile', async () => {
  await initLanguage();
  await setLanguage('ru'); // signed out: stored on the device only
  apiMock.mockResolvedValue(me('Ion')); // the profile says 'ro'
  await renderSession();
  await screen.findByText('signedOut|-|-');

  await act(() => session.signIn('tok'));

  expect(apiMock).toHaveBeenCalledWith('/me', { method: 'PATCH', body: { locale: 'ru' } });
  expect(i18n.language).toBe('ru');
});

test('after sign-in without a chosen language the profile language is used', async () => {
  await initLanguage(); // device language ro, nothing stored
  apiMock.mockResolvedValue({ ...me('Ion'), user: { ...me('Ion').user, locale: 'ru' } });
  await renderSession();
  await screen.findByText('signedOut|-|-');

  await act(() => session.signIn('tok'));

  expect(i18n.language).toBe('ru');
  expect(apiMock).not.toHaveBeenCalledWith('/me', expect.objectContaining({ method: 'PATCH' }));
});

test('setQr shows a new code at once without reloading the profile', async () => {
  await setToken('tok');
  apiMock.mockResolvedValue(me('Ion'));
  await renderSession();
  await screen.findByText('signedIn|Ion|-');
  apiMock.mockClear();

  await act(async () => session.setQr('bg1:new'));

  expect(session.me?.user.qr).toBe('bg1:new');
  expect(session.me?.user.firstName).toBe('Ion');
  expect(apiMock).not.toHaveBeenCalled();
});

test('the sign-in mode is kept on the phone and forgotten on sign-out', async () => {
  apiMock.mockResolvedValue(me('Ion'));
  await renderSession();
  await screen.findByText('signedOut|-|-');
  expect(session.mode).toBe('customer');

  await act(() => session.signIn('tok', 'staff'));
  expect(session.mode).toBe('staff');
  expect(await getMode()).toBe('staff');

  await act(() => session.setMode('customer'));
  expect(await getMode()).toBe('customer');
  await act(() => session.setMode('staff'));

  await act(() => session.signOut());
  expect(session.mode).toBe('customer');
  expect(await getMode()).toBe('customer');
});

test('a stored staff mode is used when the app starts again', async () => {
  await setToken('tok');
  const { setMode } = jest.requireActual<typeof import('@/api/credentials')>('@/api/credentials');
  await setMode('staff');
  apiMock.mockResolvedValue(me('Ion'));
  await renderSession();

  expect(await screen.findByText('signedIn|Ion|-')).toBeOnTheScreen();
  expect(session.mode).toBe('staff');
});
