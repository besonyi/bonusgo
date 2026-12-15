import { randomUUID } from 'node:crypto';
import { call, createApprovedBusiness, createTestApp, loginAs, TEST_ADMIN_PHONE } from './helpers';

type T = Awaited<ReturnType<typeof createTestApp>>;
let t: T;

beforeEach(async () => {
  t = await createTestApp();
});

const body = { name: 'Cafeneaua X', category: 'coffee', city: 'chisinau', ownerName: 'Ana', email: 'a@example.com', address: 'Str. Test 1' };

async function signUp(phone: string, name = body.name): Promise<{ id: string; token: string }> {
  const { token } = await loginAs(t.app, phone, 'Ana');
  const res = await call(t.app, 'POST', '/businesses', { token, payload: { ...body, name } });
  return { id: res.json().id, token };
}
const admin = () => loginAs(t.app, TEST_ADMIN_PHONE, 'Admin').then((a) => a.token);
const statusSeenByOwner = async (token: string) => (await call(t.app, 'GET', '/me', { token })).json().memberships[0].businessStatus;

test('only platform admins see pending businesses', async () => {
  const owner = await signUp('069000001');
  const adminToken = await admin();

  const denied = await call(t.app, 'GET', '/admin/businesses?status=pending', { token: owner.token });
  expect(denied.statusCode).toBe(403);
  expect(denied.json()).toEqual({ error: 'forbidden' });
  expect((await call(t.app, 'GET', '/admin/businesses')).statusCode).toBe(401);

  const res = await call(t.app, 'GET', '/admin/businesses?status=pending', { token: adminToken });
  expect(res.statusCode).toBe(200);
  expect(res.json()).toHaveLength(1);
  expect(res.json()[0]).toMatchObject({
    id: owner.id,
    name: 'Cafeneaua X',
    status: 'pending',
    plan: 'free',
    ownerName: 'Ana',
    email: 'a@example.com',
    ownerPhone: '+37369000001',
  });
  expect(typeof res.json()[0].createdAt).toBe('string');
});

test('the list filters by status and rejects an unknown status', async () => {
  const a = await signUp('069000001', 'Alpha');
  await signUp('069000002', 'Beta');
  const adminToken = await admin();
  await call(t.app, 'POST', `/admin/businesses/${a.id}/approve`, { token: adminToken });
  const names = async (q: string) => (await call(t.app, 'GET', `/admin/businesses${q}`, { token: adminToken })).json().map((b: { name: string }) => b.name);
  expect(await names('?status=approved')).toEqual(['Alpha']);
  expect(await names('?status=pending')).toEqual(['Beta']);
  expect(await names('')).toEqual(['Alpha', 'Beta']);
  const bad = await call(t.app, 'GET', '/admin/businesses?status=bogus', { token: adminToken });
  expect(bad.statusCode).toBe(400);
  expect(bad.json()).toEqual({ error: 'validation' });
});

test('approve changes the status seen by the owner', async () => {
  const owner = await signUp('069000001');
  const res = await call(t.app, 'POST', `/admin/businesses/${owner.id}/approve`, { token: await admin() });
  expect(res.statusCode).toBe(200);
  expect(res.json()).toMatchObject({ id: owner.id, status: 'approved', plan: 'free' });
  expect(await statusSeenByOwner(owner.token)).toBe('approved');
});

test('reject sets rejected, and a rejected business can still be approved', async () => {
  const owner = await signUp('069000001');
  const adminToken = await admin();
  const res = await call(t.app, 'POST', `/admin/businesses/${owner.id}/reject`, { token: adminToken });
  expect(res.statusCode).toBe(200);
  expect(res.json().status).toBe('rejected');
  expect(await statusSeenByOwner(owner.token)).toBe('rejected');
  expect((await call(t.app, 'POST', `/admin/businesses/${owner.id}/approve`, { token: adminToken })).json().status).toBe('approved');
});

test('approve and reject only apply from allowed states', async () => {
  const owner = await signUp('069000001');
  const adminToken = await admin();
  await call(t.app, 'POST', `/admin/businesses/${owner.id}/approve`, { token: adminToken });
  for (const action of ['approve', 'reject']) {
    const res = await call(t.app, 'POST', `/admin/businesses/${owner.id}/${action}`, { token: adminToken });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'validation' });
  }
  expect(await statusSeenByOwner(owner.token)).toBe('approved');
});

test('rejecting a rejected business is a validation error', async () => {
  const owner = await signUp('069000001');
  const adminToken = await admin();
  await call(t.app, 'POST', `/admin/businesses/${owner.id}/reject`, { token: adminToken });
  expect((await call(t.app, 'POST', `/admin/businesses/${owner.id}/reject`, { token: adminToken })).statusCode).toBe(400);
});

test('unknown or malformed business ids are not_found', async () => {
  const adminToken = await admin();
  for (const id of [randomUUID(), 'abc']) {
    for (const action of ['approve', 'reject']) {
      const res = await call(t.app, 'POST', `/admin/businesses/${id}/${action}`, { token: adminToken });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual({ error: 'not_found' });
    }
  }
});

test('non-admins cannot approve or reject', async () => {
  const owner = await signUp('069000001');
  for (const action of ['approve', 'reject']) {
    const res = await call(t.app, 'POST', `/admin/businesses/${owner.id}/${action}`, { token: owner.token });
    expect(res.statusCode).toBe(403);
  }
  expect(await statusSeenByOwner(owner.token)).toBe('pending');
});

test('createApprovedBusiness yields an approved business with a location', async () => {
  const { businessId, locationId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  const me = (await call(t.app, 'GET', '/me', { token: ownerToken })).json();
  expect(me.memberships).toMatchObject([{ businessId, businessStatus: 'approved', locations: [{ id: locationId }] }]);
});
