import { parseQr } from '@bonusgo/shared';
import { eq } from 'drizzle-orm';
import { call, createTestApp, verifyCode } from './helpers';
import { otpCodes, sessions, users } from '../src/db/schema';

type T = Awaited<ReturnType<typeof createTestApp>>;
let t: T;
const verify = (phone: string, code: string, opts: { client?: 'app' | 'web' } = {}) =>
  verifyCode(t.app, phone, code, opts);
const DAY = 24 * 3600;

beforeEach(async () => {
  t = await createTestApp();
});

test('correct code creates a user and a session', async () => {
  await t.req('069123456');
  const res = await verify('069123456', t.sms.sent[0].code);
  expect(res.statusCode).toBe(200);
  expect(res.json()).toMatchObject({ token: expect.stringMatching(/^[\w-]{43}$/), isNewUser: true });
  const me = await call(t.app, 'GET', '/me', { token: res.json().token });
  expect(me.json().user).toMatchObject({ phone: '+37369123456', firstName: null, locale: 'ro' });
  expect(parseQr(me.json().user.qr)).not.toBeNull();
  expect(me.json().memberships).toEqual([]);
  expect(me.json().isPlatformAdmin).toBe(false);
});

test('the session token is stored only as a SHA-256 hash', async () => {
  await t.req('069123456');
  const { token } = (await verify('069123456', t.sms.sent[0].code)).json();
  const [row] = await t.db.select().from(sessions);
  expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  expect(row.tokenHash).not.toContain(token);
});

test('second login is not a new user and a code works once', async () => {
  await t.req('069123456', { device: '22222222-2222-4222-8222-222222222222' });
  const first = await verify('069123456', t.sms.sent[0].code);
  expect(first.json().isNewUser).toBe(true);
  const reuse = await verify('069123456', t.sms.sent[0].code);
  expect(reuse.statusCode).toBe(400);
  expect(reuse.json()).toEqual({ error: 'code_invalid' });
  await t.req('069123456', { device: '33333333-3333-4333-8333-333333333333' });
  const second = await verify('069123456', t.sms.sent[1].code);
  expect(second.json().isNewUser).toBe(false);
  expect(await t.db.select().from(users)).toHaveLength(1);
});

test('a phone typed in a local form reaches the same account', async () => {
  await t.req('069123456');
  await verify('+37369123456', t.sms.sent[0].code);
  await t.req('069123456', { device: '44444444-4444-4444-8444-444444444444' });
  const res = await verify('373 69123456', t.sms.sent[1].code);
  expect(res.json().isNewUser).toBe(false);
});

test('a phone that never asked for a code gets code_invalid', async () => {
  const res = await verify('069555555', '123456');
  expect(res.statusCode).toBe(400);
  expect(res.json()).toEqual({ error: 'code_invalid' });
});

test('an invalid phone is invalid_phone and a malformed code is a validation error', async () => {
  expect((await verify('abc', '123456')).json()).toEqual({ error: 'invalid_phone' });
  expect((await verify('069123456', '12')).json()).toEqual({ error: 'validation' });
});

test('code expires after 5 minutes', async () => {
  await t.req('069123456');
  t.clock.advance(301);
  const res = await verify('069123456', t.sms.sent[0].code);
  expect(res.statusCode).toBe(400);
  expect(res.json()).toEqual({ error: 'code_expired' });
});

test('code is still good just before 5 minutes', async () => {
  await t.req('069123456');
  t.clock.advance(299);
  expect((await verify('069123456', t.sms.sent[0].code)).statusCode).toBe(200);
});

test('5 wrong attempts lock the code', async () => {
  await t.req('069123456');
  for (let i = 0; i < 5; i++) expect((await verify('069123456', '000000')).json()).toEqual({ error: 'code_invalid' });
  const locked = await verify('069123456', t.sms.sent[0].code);
  expect(locked.statusCode).toBe(429);
  expect(locked.json()).toEqual({ error: 'too_many_attempts' });
  const [row] = await t.db.select().from(otpCodes);
  expect(row.attempts).toBe(5);
  expect(row.consumedAt).toBeNull();
});

test('a wrong guess does not burn the code before the limit', async () => {
  await t.req('069123456');
  for (let i = 0; i < 4; i++) await verify('069123456', '000000');
  expect((await verify('069123456', t.sms.sent[0].code)).statusCode).toBe(200);
});

test('a newer code replaces older ones, and using one voids the rest', async () => {
  await t.req('069123456', { device: '22222222-2222-4222-8222-222222222222' });
  t.clock.advance(30);
  await t.req('069123456', { device: '33333333-3333-4333-8333-333333333333' });
  const [older, newer] = t.sms.sent;
  expect((await verify('069123456', older.code)).json()).toEqual({ error: 'code_invalid' });
  expect((await verify('069123456', newer.code)).statusCode).toBe(200);
  expect((await verify('069123456', older.code)).json()).toEqual({ error: 'code_invalid' });
});

test('two simultaneous verifies with the same correct code give exactly one success and one user', async () => {
  await t.req('069123456');
  const results = await Promise.all(
    Array.from({ length: 6 }, () => verify('069123456', t.sms.sent[0].code)),
  );
  expect(results.filter((r) => r.statusCode === 200)).toHaveLength(1);
  const failures = results.filter((r) => r.statusCode !== 200);
  expect(failures).toHaveLength(5);
  for (const f of failures) expect(f.json()).toEqual({ error: 'code_invalid' });
  expect(await t.db.select().from(users)).toHaveLength(1);
  expect(await t.db.select().from(sessions)).toHaveLength(1);
});

test('simultaneous wrong guesses cannot exceed 5 attempts', async () => {
  await t.req('069123456');
  const results = await Promise.all(Array.from({ length: 12 }, () => verify('069123456', '000000')));
  expect(results.filter((r) => r.json().error === 'code_invalid')).toHaveLength(5);
  expect(results.filter((r) => r.json().error === 'too_many_attempts')).toHaveLength(7);
  const [row] = await t.db.select().from(otpCodes);
  expect(row.attempts).toBe(5);
  expect((await verify('069123456', t.sms.sent[0].code)).json()).toEqual({ error: 'too_many_attempts' });
});

test('verifying links pending invitations for that phone', async () => {
  const { businesses, memberships } = await import('../src/db/schema');
  const [b] = await t.db
    .insert(businesses)
    .values({ name: 'Cafe', category: 'coffee', city: 'chisinau', ownerName: 'O', email: 'o@x.md', status: 'approved' })
    .returning();
  await t.db.insert(memberships).values({ businessId: b.id, invitedPhone: '+37369123456', role: 'staff' });
  await t.req('069123456');
  await verify('069123456', t.sms.sent[0].code);
  const [m] = await t.db.select().from(memberships);
  expect(m.userId).not.toBeNull();
  expect(m.acceptedAt).toEqual(t.clock.now());
});

test('session lasts 180 days from last use', async () => {
  await t.req('069123456');
  const { token } = (await verify('069123456', t.sms.sent[0].code)).json();
  t.clock.advance(179 * DAY);
  expect((await call(t.app, 'GET', '/me', { token })).statusCode).toBe(200);
  t.clock.advance(179 * DAY);
  expect((await call(t.app, 'GET', '/me', { token })).statusCode).toBe(200);
  t.clock.advance(181 * DAY);
  const res = await call(t.app, 'GET', '/me', { token });
  expect(res.statusCode).toBe(401);
  expect(res.json()).toEqual({ error: 'unauthenticated' });
});

test('use within the hour does not write; use after an hour extends', async () => {
  await t.req('069123456');
  const { token } = (await verify('069123456', t.sms.sent[0].code)).json();
  const [created] = await t.db.select().from(sessions);
  t.clock.advance(30 * 60);
  await call(t.app, 'GET', '/me', { token });
  expect((await t.db.select().from(sessions))[0].lastUsedAt).toEqual(created.lastUsedAt);
  t.clock.advance(31 * 60);
  await call(t.app, 'GET', '/me', { token });
  const [after] = await t.db.select().from(sessions);
  expect(after.lastUsedAt).toEqual(t.clock.now());
  expect(after.expiresAt).toEqual(new Date(t.clock.now().getTime() + 180 * DAY * 1000));
});

test('missing, malformed and unknown tokens are unauthenticated', async () => {
  expect((await call(t.app, 'GET', '/me')).json()).toEqual({ error: 'unauthenticated' });
  expect((await call(t.app, 'GET', '/me', { token: 'nope' })).statusCode).toBe(401);
  expect((await call(t.app, 'GET', '/me', { token: 'A'.repeat(43) })).statusCode).toBe(401);
});

test('a suspended user is unauthenticated', async () => {
  await t.req('069123456');
  const { token } = (await verify('069123456', t.sms.sent[0].code)).json();
  await t.db.update(users).set({ status: 'suspended' });
  const res = await call(t.app, 'GET', '/me', { token });
  expect(res.statusCode).toBe(401);
  expect(res.json()).toEqual({ error: 'unauthenticated' });
});

test('logout revokes', async () => {
  await t.req('069123456');
  const { token } = (await verify('069123456', t.sms.sent[0].code)).json();
  expect((await call(t.app, 'POST', '/auth/logout', { token })).statusCode).toBe(204);
  const res = await call(t.app, 'GET', '/me', { token });
  expect(res.statusCode).toBe(401);
  expect(res.json()).toEqual({ error: 'unauthenticated' });
  expect((await t.db.select().from(sessions))[0].revokedAt).not.toBeNull();
});

test('logout without a session is unauthenticated', async () => {
  expect((await call(t.app, 'POST', '/auth/logout')).statusCode).toBe(401);
});

describe('web client', () => {
  const webLogin = async () => {
    await t.req('069123456');
    const res = await verify('069123456', t.sms.sent[0].code, { client: 'web' });
    const cookie = res.cookies.find((c) => c.name === 'bg_session')!;
    return { res, cookie };
  };

  test('gets a bg_session cookie that works for GET, and no token in the body', async () => {
    const { res, cookie } = await webLogin();
    // The httpOnly cookie is the only copy of the session token.
    expect(res.json()).toEqual({ isNewUser: true });
    expect(cookie).toMatchObject({
      value: expect.stringMatching(/^[\w-]{43}$/),
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
      path: '/',
      maxAge: 180 * DAY,
    });
    const me = await call(t.app, 'GET', '/me', { headers: { cookie: `bg_session=${cookie.value}` } });
    expect(me.statusCode).toBe(200);
  });

  test('app client gets the token in the body and no cookie', async () => {
    await t.req('069123456');
    const res = await verify('069123456', t.sms.sent[0].code);
    expect(res.json()).toEqual({ token: expect.stringMatching(/^[\w-]{43}$/), isNewUser: true });
    expect(res.cookies).toHaveLength(0);
  });

  test('cookie POST without matching Origin is refused', async () => {
    const { cookie } = await webLogin();
    const headers = { cookie: `bg_session=${cookie.value}` };
    for (const origin of [undefined, 'https://evil.example', 'http://localhost:5173.evil.example']) {
      const res = await call(t.app, 'POST', '/me/qr/regenerate', {
        headers: origin ? { ...headers, origin } : headers,
      });
      expect(res.statusCode).toBe(403);
      expect(res.json()).toEqual({ error: 'forbidden' });
    }
    const ok = await call(t.app, 'POST', '/me/qr/regenerate', {
      headers: { ...headers, origin: 'http://localhost:5173' },
    });
    expect(ok.statusCode).toBe(200);
  });

  test('a Bearer request needs no Origin', async () => {
    const { cookie } = await webLogin();
    expect((await call(t.app, 'POST', '/me/qr/regenerate', { token: cookie.value })).statusCode).toBe(200);
  });

  test('logout clears the cookie and revokes', async () => {
    const { cookie } = await webLogin();
    const headers = { cookie: `bg_session=${cookie.value}`, origin: 'http://localhost:5173' };
    const out = await call(t.app, 'POST', '/auth/logout', { headers });
    expect(out.statusCode).toBe(204);
    expect(out.cookies.find((c) => c.name === 'bg_session')).toMatchObject({ value: '', path: '/' });
    expect((await call(t.app, 'GET', '/me', { headers })).statusCode).toBe(401);
  });

  test('logout after an hour still clears the cookie instead of renewing it', async () => {
    const { cookie } = await webLogin();
    t.clock.advance(2 * 3600);
    const headers = { cookie: `bg_session=${cookie.value}`, origin: 'http://localhost:5173' };
    const out = await call(t.app, 'POST', '/auth/logout', { headers });
    expect(out.statusCode).toBe(204);
    const cookies = out.cookies.filter((c) => c.name === 'bg_session');
    expect(cookies).toHaveLength(1);
    expect(cookies[0]).toMatchObject({ value: '', maxAge: 0, path: '/' });
  });

  test('logout by cookie without Origin is refused', async () => {
    const { cookie } = await webLogin();
    const res = await call(t.app, 'POST', '/auth/logout', { headers: { cookie: `bg_session=${cookie.value}` } });
    expect(res.statusCode).toBe(403);
  });

  test('using the cookie after an hour renews its max-age', async () => {
    const { cookie } = await webLogin();
    t.clock.advance(2 * 3600);
    const me = await call(t.app, 'GET', '/me', { headers: { cookie: `bg_session=${cookie.value}` } });
    expect(me.cookies.find((c) => c.name === 'bg_session')).toMatchObject({ value: cookie.value, maxAge: 180 * DAY });
  });
});
