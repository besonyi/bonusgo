import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { call, createApprovedBusiness, createTestApp, loginAs, TEST_ADMIN_PHONE } from './helpers';
import { memberships } from '../src/db/schema';

type T = Awaited<ReturnType<typeof createTestApp>>;
let t: T;

beforeEach(async () => {
  t = await createTestApp();
});

const signUpBody = {
  name: 'Cafeneaua X',
  category: 'coffee',
  city: 'chisinau',
  ownerName: 'Ana',
  email: 'a@example.com',
  address: 'Str. Test 1',
};
const post = (url: string, token: string, payload?: unknown) => call(t.app, 'POST', url, { token, payload });
const get = (url: string, token: string) => call(t.app, 'GET', url, { token });
const del = (url: string, token: string) => call(t.app, 'DELETE', url, { token });
const memberships_ = async (token: string) => (await get('/me', token)).json().memberships;

test('sign-up creates a pending business with the caller as owner', async () => {
  const { token } = await loginAs(t.app, '069000001', 'Ana');
  const res = await post('/businesses', token, signUpBody);
  expect(res.statusCode).toBe(201);
  expect(res.json()).toMatchObject({ status: 'pending', plan: 'free' });
  expect(await memberships_(token)).toMatchObject([
    { role: 'owner', businessStatus: 'pending', locations: [{ address: 'Str. Test 1' }] },
  ]);
  const [row] = await t.db.select().from(memberships);
  expect(row).toMatchObject({ invitedPhone: '+37369000001', role: 'owner' });
  expect(row.acceptedAt).not.toBeNull();
});

test('sign-up requires login', async () => {
  const res = await call(t.app, 'POST', '/businesses', { payload: signUpBody });
  expect(res.statusCode).toBe(401);
});

test('a person can sign up several businesses', async () => {
  const { token } = await loginAs(t.app, '069000001', 'Ana');
  expect((await post('/businesses', token, signUpBody)).statusCode).toBe(201);
  expect((await post('/businesses', token, { ...signUpBody, name: 'Second' })).statusCode).toBe(201);
  expect(await memberships_(token)).toHaveLength(2);
});

test.each([
  { category: 'spaceship' },
  { city: 'paris' },
  { name: 'X' },
  { email: 'not-an-email' },
  { address: 'ab' },
  { ownerName: '' },
])('invalid sign-up %j is rejected', async (patch) => {
  const { token } = await loginAs(t.app, '069000001', 'Ana');
  const res = await post('/businesses', token, { ...signUpBody, ...patch });
  expect(res.statusCode).toBe(400);
  expect(res.json()).toEqual({ error: 'validation' });
  expect(await memberships_(token)).toEqual([]);
});

test('unknown category is rejected', async () => {
  const { token } = await loginAs(t.app, '069000001', 'Ana');
  const res = await post('/businesses', token, { ...signUpBody, category: 'nope' });
  expect(res.statusCode).toBe(400);
  expect(res.json()).toEqual({ error: 'validation' });
});

test('owner and staff can read the business, with its locations', async () => {
  const { businessId, locationId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  await post(`/businesses/${businessId}/staff`, ownerToken, { phone: '069000002' });
  const staff = await loginAs(t.app, '069000002', 'Vlad');
  for (const token of [ownerToken, staff.token]) {
    const res = await get(`/businesses/${businessId}`, token);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      id: businessId,
      status: 'approved',
      plan: 'free',
      locations: [{ id: locationId, address: 'Str. Test 1' }],
    });
  }
});

test('a non-member cannot read the business', async () => {
  const { businessId } = await createApprovedBusiness(t.app, '069000001');
  const other = await loginAs(t.app, '069000009', 'Zed');
  const res = await get(`/businesses/${businessId}`, other.token);
  expect(res.statusCode).toBe(403);
  expect(res.json()).toEqual({ error: 'forbidden' });
});

test('invite by local-format phone is accepted on first login', async () => {
  const { businessId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  expect((await post(`/businesses/${businessId}/staff`, ownerToken, { phone: '069 000 002' })).statusCode).toBe(201);
  const staff = await loginAs(t.app, '+37369000002', 'Vlad');
  expect(await memberships_(staff.token)).toMatchObject([{ businessId, role: 'staff' }]);
});

test('invite of an existing user is accepted at once', async () => {
  const { businessId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  const vlad = await loginAs(t.app, '069000002', 'Vlad');
  const res = await post(`/businesses/${businessId}/staff`, ownerToken, { phone: '373 69000002' });
  expect(res.statusCode).toBe(201);
  expect(res.json()).toMatchObject({ phone: '+37369000002', firstName: 'Vlad', role: 'staff', accepted: true });
  const list = (await get(`/businesses/${businessId}/staff`, ownerToken)).json();
  expect(list).toMatchObject([
    { phone: '+37369000001', role: 'owner', accepted: true },
    { phone: '+37369000002', firstName: 'Vlad', role: 'staff', accepted: true },
  ]);
  expect(await memberships_(vlad.token)).toMatchObject([{ businessId, role: 'staff' }]);
});

test('an invite for a number without an account is listed as not accepted', async () => {
  const { businessId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  await post(`/businesses/${businessId}/staff`, ownerToken, { phone: '069000002' });
  const list = (await get(`/businesses/${businessId}/staff`, ownerToken)).json();
  expect(list).toMatchObject([{ role: 'owner' }, { phone: '+37369000002', firstName: null, role: 'staff', accepted: false }]);
});

test('an invalid phone is rejected', async () => {
  const { businessId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  const res = await post(`/businesses/${businessId}/staff`, ownerToken, { phone: '12' });
  expect(res.statusCode).toBe(400);
  expect(res.json()).toEqual({ error: 'invalid_phone' });
});

test('inviting the same phone twice returns the existing membership', async () => {
  const { businessId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  const first = await post(`/businesses/${businessId}/staff`, ownerToken, { phone: '069000002' });
  const second = await post(`/businesses/${businessId}/staff`, ownerToken, { phone: '+37369000002' });
  expect(second.statusCode).toBe(201);
  expect(second.json()).toEqual(first.json());
  expect((await get(`/businesses/${businessId}/staff`, ownerToken)).json()).toHaveLength(2);
});

test('inviting the owner\'s own phone returns the owner membership unchanged', async () => {
  const { businessId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  const res = await post(`/businesses/${businessId}/staff`, ownerToken, { phone: '069000001' });
  expect(res.statusCode).toBe(201);
  expect(res.json()).toMatchObject({ phone: '+37369000001', role: 'owner', accepted: true });
  expect((await get(`/businesses/${businessId}/staff`, ownerToken)).json()).toHaveLength(1);
  expect(await memberships_(ownerToken)).toMatchObject([{ role: 'owner' }]);
});

test('staff cannot invite, list or remove staff', async () => {
  const { businessId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  const invited = await post(`/businesses/${businessId}/staff`, ownerToken, { phone: '069000002' });
  const staff = await loginAs(t.app, '069000002', 'Vlad');
  const attempts = [
    await post(`/businesses/${businessId}/staff`, staff.token, { phone: '069000003' }),
    await get(`/businesses/${businessId}/staff`, staff.token),
    await del(`/businesses/${businessId}/staff/${invited.json().id}`, staff.token),
  ];
  for (const res of attempts) {
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({ error: 'forbidden' });
  }
  expect(await memberships_(staff.token)).toHaveLength(1);
});

test('removed staff lose the membership', async () => {
  const { businessId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  const invited = await post(`/businesses/${businessId}/staff`, ownerToken, { phone: '069000002' });
  const staff = await loginAs(t.app, '069000002', 'Vlad');
  expect(await memberships_(staff.token)).toHaveLength(1);
  const res = await del(`/businesses/${businessId}/staff/${invited.json().id}`, ownerToken);
  expect(res.statusCode).toBe(204);
  expect(await memberships_(staff.token)).toEqual([]);
  const list = (await get(`/businesses/${businessId}/staff`, ownerToken)).json();
  expect(list).toHaveLength(1);
  expect((await get(`/businesses/${businessId}`, staff.token)).statusCode).toBe(403);
});

test('an invitation removed before first login is not accepted', async () => {
  const { businessId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  const invited = await post(`/businesses/${businessId}/staff`, ownerToken, { phone: '069000002' });
  await del(`/businesses/${businessId}/staff/${invited.json().id}`, ownerToken);
  const staff = await loginAs(t.app, '069000002', 'Vlad');
  expect(await memberships_(staff.token)).toEqual([]);
  const [row] = await t.db.select().from(memberships).where(eq(memberships.id, invited.json().id));
  expect(row.userId).toBeNull();
  expect(row.acceptedAt).toBeNull();
});

test('re-inviting a removed phone creates a new membership', async () => {
  const { businessId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  const first = await post(`/businesses/${businessId}/staff`, ownerToken, { phone: '069000002' });
  await del(`/businesses/${businessId}/staff/${first.json().id}`, ownerToken);
  const again = await post(`/businesses/${businessId}/staff`, ownerToken, { phone: '069000002' });
  expect(again.statusCode).toBe(201);
  expect(again.json().id).not.toBe(first.json().id);
  const staff = await loginAs(t.app, '069000002', 'Vlad');
  expect(await memberships_(staff.token)).toMatchObject([{ businessId, role: 'staff' }]);
});

test('an owner membership cannot be removed', async () => {
  const { businessId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  const list = (await get(`/businesses/${businessId}/staff`, ownerToken)).json();
  const res = await del(`/businesses/${businessId}/staff/${list[0].id}`, ownerToken);
  expect(res.statusCode).toBe(403);
  expect(res.json()).toEqual({ error: 'forbidden' });
  expect(await memberships_(ownerToken)).toHaveLength(1);
});

test('removing a membership of another business or an unknown id is not_found', async () => {
  const a = await createApprovedBusiness(t.app, '069000001');
  const b = await createApprovedBusiness(t.app, '069000003');
  const inB = await post(`/businesses/${b.businessId}/staff`, b.ownerToken, { phone: '069000004' });
  for (const id of [inB.json().id, randomUUID()]) {
    const res = await del(`/businesses/${a.businessId}/staff/${id}`, a.ownerToken);
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'not_found' });
  }
  expect((await get(`/businesses/${b.businessId}/staff`, b.ownerToken)).json()).toHaveLength(2);
});

test('an already removed membership is not_found', async () => {
  const { businessId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  const invited = await post(`/businesses/${businessId}/staff`, ownerToken, { phone: '069000002' });
  await del(`/businesses/${businessId}/staff/${invited.json().id}`, ownerToken);
  expect((await del(`/businesses/${businessId}/staff/${invited.json().id}`, ownerToken)).statusCode).toBe(404);
});

test('route parameters that are not UUIDs are not_found, never a 500', async () => {
  const { businessId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  const urls = [
    ['GET', '/businesses/abc'],
    ['GET', '/businesses/abc/staff'],
    ['POST', '/businesses/abc/staff'],
    ['DELETE', `/businesses/${businessId}/staff/abc`],
    ['DELETE', '/businesses/abc/staff/abc'],
  ] as const;
  for (const [method, url] of urls) {
    const res = await call(t.app, method, url, { token: ownerToken, payload: method === 'POST' ? { phone: '069000002' } : undefined });
    expect(res.statusCode, `${method} ${url}`).toBe(404);
    expect(res.json()).toEqual({ error: 'not_found' });
  }
});

test('an unknown business is forbidden for a member check', async () => {
  const { token } = await loginAs(t.app, '069000001', 'Ana');
  const res = await get(`/businesses/${randomUUID()}`, token);
  expect(res.statusCode).toBe(403);
});

test('business routes require login', async () => {
  const { businessId } = await createApprovedBusiness(t.app, '069000001');
  expect((await call(t.app, 'GET', `/businesses/${businessId}`)).statusCode).toBe(401);
  expect((await call(t.app, 'GET', `/businesses/${businessId}/staff`)).statusCode).toBe(401);
});

/** Signs a business up and, unless `decision` is 'pending', has the admin decide on it. */
async function unapprovedBusiness(decision: 'pending' | 'rejected') {
  const { token } = await loginAs(t.app, '069000001', 'Ana');
  const businessId: string = (await post('/businesses', token, signUpBody)).json().id;
  if (decision === 'rejected') {
    const admin = await loginAs(t.app, TEST_ADMIN_PHONE, 'Admin');
    expect((await post(`/admin/businesses/${businessId}/reject`, admin.token)).statusCode).toBe(200);
  }
  return { businessId, ownerToken: token };
}

test.each(['pending', 'rejected'] as const)('a %s business cannot invite staff', async (decision) => {
  const { businessId, ownerToken } = await unapprovedBusiness(decision);
  await loginAs(t.app, '069000002', 'Vlad'); // a registered phone gets the same answer
  for (const phone of ['069000002', '069000003']) {
    const res = await post(`/businesses/${businessId}/staff`, ownerToken, { phone });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({ error: 'business_not_approved' });
  }
  const rows = await t.db.select().from(memberships).where(eq(memberships.businessId, businessId));
  expect(rows).toMatchObject([{ role: 'owner' }]);
});

test('a business that is not approved can still list and remove staff', async () => {
  const { businessId, ownerToken } = await unapprovedBusiness('pending');
  const [invited] = await t.db
    .insert(memberships)
    .values({ businessId, invitedPhone: '+37369000002', role: 'staff' })
    .returning();
  const list = await get(`/businesses/${businessId}/staff`, ownerToken);
  expect(list.statusCode).toBe(200);
  expect(list.json()).toMatchObject([{ role: 'owner' }, { phone: '+37369000002', role: 'staff' }]);
  expect((await del(`/businesses/${businessId}/staff/${invited.id}`, ownerToken)).statusCode).toBe(204);
  expect((await get(`/businesses/${businessId}/staff`, ownerToken)).json()).toHaveLength(1);
});

test('invites are limited to 20 per owner per rolling hour', async () => {
  const a = await createApprovedBusiness(t.app, '069000001');
  const b = await createApprovedBusiness(t.app, '069000099');
  await loginAs(t.app, '069100000', 'Known');
  const invite = (phone: string, who = a) => post(`/businesses/${who.businessId}/staff`, who.ownerToken, { phone });

  expect((await invite('069100000')).statusCode).toBe(201);
  t.clock.advance(10);
  for (let i = 1; i < 20; i++) {
    // Registered or not, valid or not, every invite counts.
    const res = await invite(i % 5 === 0 ? '12' : `0691000${String(i).padStart(2, '0')}`);
    expect(res.statusCode).not.toBe(429);
  }
  const limited = await invite('069100050');
  expect(limited.statusCode).toBe(429);
  expect(limited.json()).toEqual({ error: 'rate_limited', retryAfterSeconds: 3590 });
  const rows = await t.db.select().from(memberships).where(eq(memberships.invitedPhone, '+37369100050'));
  expect(rows).toEqual([]);

  // Another owner is not affected.
  expect((await invite('069100051', b)).statusCode).toBe(201);

  t.clock.advance(3590); // the first invite leaves the window
  expect((await invite('069100050')).statusCode).toBe(201);
  expect((await invite('069100052')).json()).toEqual({ error: 'rate_limited', retryAfterSeconds: 10 });
});
