import { screen } from '@testing-library/react';
import ro from '../../i18n/ro.json';
import { fakeApi, me, ownerOf, renderApp } from '../../test/fakeApi';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test('a visitor without a session is sent to the login page', async () => {
  fakeApi({ 'GET /me': { status: 401, body: { error: 'unauthenticated' } } });
  const { location } = renderApp('/b/b1/staff');

  expect(await screen.findByRole('heading', { name: ro.login.phoneTitle })).toBeInTheDocument();
  expect(location()).toBe('/login');
});

test('logs in with phone and code as the web client and never keeps the code', async () => {
  let signedIn = false;
  const server = fakeApi({
    'GET /me': () =>
      signedIn
        ? { status: 200, body: me({ memberships: [ownerOf('b1', 'Cafeneaua Albastră')] }) }
        : { status: 401, body: { error: 'unauthenticated' } },
    'POST /auth/request-code': { status: 204 },
    'POST /auth/verify': () => {
      signedIn = true;
      // The session comes as an httpOnly cookie; the web client gets no token in the body.
      return { status: 200, body: { isNewUser: false } };
    },
    'GET /businesses/b1/programs': { status: 200, body: { stamps: null, discount: null, points: null, maxBillMinor: 1_000_000, inkColor: null } },
  });
  const { user, location } = renderApp('/login');

  await user.type(await screen.findByLabelText(ro.login.phoneLabel), '069 123 456{Enter}');
  await user.type(await screen.findByLabelText(ro.login.codeLabel), '123456');

  expect(await screen.findByText(ro.status.approvedTitle)).toBeInTheDocument();
  expect(location()).toBe('/b/b1');
  const [request] = server.callsTo('POST', '/auth/request-code');
  const [verify] = server.callsTo('POST', '/auth/verify');
  expect(request.body).toEqual({ phone: '069 123 456', locale: 'ro' });
  expect(verify.body).toEqual({ phone: '069 123 456', code: '123456', client: 'web' });
  expect(verify.headers['X-Device-Id']).toMatch(UUID);
  expect(request.headers['X-Device-Id']).toBe(verify.headers['X-Device-Id']);
  expect(verify.credentials).toBe('include');
  const stored = Object.keys(localStorage).map((key) => localStorage.getItem(key)).join(' ');
  expect(stored).not.toContain('123456');
});

test('a wrong code is announced and the field is cleared for another try', async () => {
  fakeApi({
    'POST /auth/request-code': { status: 204 },
    'POST /auth/verify': { status: 400, body: { error: 'code_invalid' } },
  });
  const { user } = renderApp('/login');

  await user.type(await screen.findByLabelText(ro.login.phoneLabel), '069123456{Enter}');
  const code = await screen.findByLabelText(ro.login.codeLabel);
  await user.type(code, '000000');

  expect(await screen.findByText(ro.errors.code_invalid)).toBeInTheDocument();
  expect(code).toHaveAttribute('aria-invalid', 'true');
  expect(code).toHaveValue('');
});

test('a user without a first name is asked for it once', async () => {
  let current = me({ firstName: null });
  const server = fakeApi({
    'GET /me': () => ({ status: 200, body: current }),
    'PATCH /me': ({ body }) => {
      current = me({ firstName: (body as { firstName: string }).firstName });
      return { status: 200, body: current };
    },
  });
  const { user } = renderApp('/');

  await user.type(await screen.findByLabelText(ro.name.label), 'Ion{Enter}');

  expect(await screen.findByRole('heading', { name: ro.signup.title })).toBeInTheDocument();
  expect(server.callsTo('PATCH', '/me')[0].body).toEqual({ firstName: 'Ion' });
});
