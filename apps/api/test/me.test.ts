import { parseQr } from '@bonusgo/shared';
import { call, createTestApp, loginAs } from './helpers';
import { businesses, locations, memberships, users } from '../src/db/schema';

type T = Awaited<ReturnType<typeof createTestApp>>;
let t: T;

beforeEach(async () => {
  t = await createTestApp();
});

test('PATCH /me sets the name', async () => {
  const { token } = await loginAs(t.app, '069123456');
  const res = await call(t.app, 'PATCH', '/me', { token, payload: { firstName: 'Ion' } });
  expect(res.statusCode).toBe(200);
  expect(res.json().user.firstName).toBe('Ion');
  expect((await call(t.app, 'GET', '/me', { token })).json().user.firstName).toBe('Ion');
});

test('PATCH /me sets birthday and locale, and birthday can be cleared', async () => {
  const { token } = await loginAs(t.app, '069123456', 'Ion');
  const res = await call(t.app, 'PATCH', '/me', { token, payload: { birthday: '1990-05-17', locale: 'ru' } });
  expect(res.json().user).toMatchObject({ firstName: 'Ion', birthday: '1990-05-17', locale: 'ru' });
  const cleared = await call(t.app, 'PATCH', '/me', { token, payload: { birthday: null } });
  expect(cleared.json().user).toMatchObject({ birthday: null, locale: 'ru' });
});

test.each([
  { firstName: '' },
  { firstName: '   ' },
  { firstName: 'x'.repeat(41) },
  { birthday: '17.05.1990' },
  { birthday: '1990-02-31' },
  { locale: 'fr' },
  { firstName: 5 },
])('invalid profile %j is rejected', async (payload) => {
  const { token } = await loginAs(t.app, '069123456', 'Ion');
  const res = await call(t.app, 'PATCH', '/me', { token, payload });
  expect(res.statusCode).toBe(400);
  expect(res.json()).toEqual({ error: 'validation' });
  expect((await call(t.app, 'GET', '/me', { token })).json().user.firstName).toBe('Ion');
});

test('a 40-character name is accepted', async () => {
  const { token } = await loginAs(t.app, '069123456');
  const res = await call(t.app, 'PATCH', '/me', { token, payload: { firstName: 'x'.repeat(40) } });
  expect(res.statusCode).toBe(200);
});

test('/me needs a session', async () => {
  expect((await call(t.app, 'PATCH', '/me', { payload: { firstName: 'Ion' } })).statusCode).toBe(401);
  expect((await call(t.app, 'POST', '/me/qr/regenerate')).statusCode).toBe(401);
});

test('regenerating the QR invalidates the old one', async () => {
  const { token } = await loginAs(t.app, '069123456', 'Ion');
  const before = (await call(t.app, 'GET', '/me', { token })).json().user.qr;
  const after = (await call(t.app, 'POST', '/me/qr/regenerate', { token })).json().qr;
  expect(after).not.toBe(before);
  expect(parseQr(after)).not.toBeNull();
  expect((await call(t.app, 'GET', '/me', { token })).json().user.qr).toBe(after);
  const stored = await t.db.select({ qrToken: users.qrToken }).from(users);
  expect(stored.map((u) => u.qrToken)).toEqual([parseQr(after)]);
});

test('each user gets a different QR', async () => {
  const a = await loginAs(t.app, '069111111');
  const b = await loginAs(t.app, '069222222');
  const qa = (await call(t.app, 'GET', '/me', { token: a.token })).json().user.qr;
  const qb = (await call(t.app, 'GET', '/me', { token: b.token })).json().user.qr;
  expect(qa).not.toBe(qb);
});

test('isPlatformAdmin follows PLATFORM_ADMIN_PHONES', async () => {
  const c = await createTestApp({ platformAdminPhones: ['+37369999999'] });
  const admin = await loginAs(c.app, '069999999');
  const other = await loginAs(c.app, '069111111');
  expect((await call(c.app, 'GET', '/me', { token: admin.token })).json().isPlatformAdmin).toBe(true);
  expect((await call(c.app, 'GET', '/me', { token: other.token })).json().isPlatformAdmin).toBe(false);
});

test('memberships list accepted, non-removed ones with their locations', async () => {
  const { token, userId } = await loginAs(t.app, '069123456', 'Ion');
  const mk = async (name: string, status: 'approved' | 'pending') => {
    const [b] = await t.db
      .insert(businesses)
      .values({ name, category: 'coffee', city: 'chisinau', ownerName: 'O', email: 'o@x.md', status })
      .returning();
    return b;
  };
  const cafe = await mk('Cafe', 'approved');
  const pending = await mk('Pending Bar', 'pending');
  const removed = await mk('Removed', 'approved');
  const invited = await mk('Invited', 'approved');
  const other = await mk('Other', 'approved');
  await t.db.insert(locations).values([
    { businessId: cafe.id, address: 'Str. A 1' },
    { businessId: cafe.id, address: 'Str. B 2' },
    { businessId: pending.id, address: 'Str. C 3' },
    { businessId: other.id, address: 'Str. D 4' },
  ]);
  const now = t.clock.now();
  await t.db.insert(memberships).values([
    { businessId: cafe.id, userId, invitedPhone: '+37369123456', role: 'owner', acceptedAt: now },
    { businessId: pending.id, userId, invitedPhone: '+37369123456', role: 'staff', acceptedAt: now },
    { businessId: removed.id, userId, invitedPhone: '+37369123456', role: 'staff', acceptedAt: now, removedAt: now },
    { businessId: invited.id, invitedPhone: '+37369123456', role: 'staff' },
    { businessId: other.id, invitedPhone: '+37369777777', role: 'owner', acceptedAt: now },
  ]);
  const { memberships: ms } = (await call(t.app, 'GET', '/me', { token })).json();
  expect(ms).toHaveLength(2);
  const byName = Object.fromEntries(ms.map((m: { businessName: string }) => [m.businessName, m]));
  expect(byName['Cafe']).toMatchObject({ businessId: cafe.id, businessStatus: 'approved', role: 'owner' });
  expect(byName['Cafe'].locations.map((l: { address: string }) => l.address).sort()).toEqual(['Str. A 1', 'Str. B 2']);
  expect(byName['Cafe'].locations[0]).toEqual({ id: expect.any(String), address: expect.any(String) });
  expect(byName['Pending Bar']).toMatchObject({ businessStatus: 'pending', role: 'staff' });
});
