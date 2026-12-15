import { eq } from 'drizzle-orm';
import { stampPrograms } from '../src/db/schema';
import { call, createApprovedBusiness, createTestApp, loginAs } from './helpers';

type T = Awaited<ReturnType<typeof createTestApp>>;
let t: T;

beforeEach(async () => {
  t = await createTestApp();
});

const valid = {
  stampName: 'cafea',
  stampsRequired: 10,
  rewardTextRo: 'O cafea gratuită',
  rewardTextRu: 'Бесплатный кофе',
  rewardTextEn: 'A free coffee',
  welcomeBonus: 1,
};

async function setup() {
  const b = await createApprovedBusiness(t.app, '069000001');
  const put = (payload: unknown, token = b.ownerToken) =>
    call(t.app, 'PUT', `/businesses/${b.businessId}/program`, { token, payload });
  const get = (token = b.ownerToken) => call(t.app, 'GET', `/businesses/${b.businessId}/program`, { token });
  return { ...b, put, get };
}

test('owner sets and reads the program', async () => {
  const { put, get } = await setup();
  const saved = await put(valid);
  expect(saved.statusCode).toBe(200);
  expect(saved.json()).toEqual(valid);
  const read = await get();
  expect(read.statusCode).toBe(200);
  expect(read.json()).toEqual(valid);
});

test('PUT replaces the program and stamps updated_at from the clock', async () => {
  const { put, get, businessId } = await setup();
  await put(valid);
  t.clock.advance(3600);
  const changed = { ...valid, stampsRequired: 8, rewardTextRu: 'Кофе в подарок' };
  expect((await put(changed)).json()).toEqual(changed);
  expect((await get()).json()).toEqual(changed);
  const rows = await t.db.select().from(stampPrograms).where(eq(stampPrograms.businessId, businessId));
  expect(rows).toHaveLength(1);
  expect(rows[0].updatedAt).toEqual(t.clock.now());
});

test('rewardTextEn is optional: left out or blank it is stored as null', async () => {
  const { put, get } = await setup();
  const { rewardTextEn: _omit, ...without } = valid;
  expect((await put(without)).json()).toEqual({ ...without, rewardTextEn: null });
  expect((await put({ ...valid, rewardTextEn: '  ' })).json()).toEqual({ ...valid, rewardTextEn: null });
  expect((await get()).json()).toEqual({ ...valid, rewardTextEn: null });
  expect((await put({ ...valid, rewardTextEn: 'x'.repeat(81) })).statusCode).toBe(400);
});

test('no program yet', async () => {
  const { get } = await setup();
  const res = await get();
  expect(res.statusCode).toBe(404);
  expect(res.json()).toEqual({ error: 'no_program' });
});

test('an owner can set the program while the business is pending', async () => {
  const { token } = await loginAs(t.app, '069000009', 'Ana');
  const created = await call(t.app, 'POST', '/businesses', {
    token,
    payload: { name: 'Pending Cafe', category: 'coffee', city: 'chisinau', ownerName: 'Ana', email: 'a@example.com', address: 'Str. Test 1' },
  });
  expect(created.json().status).toBe('pending');
  const res = await call(t.app, 'PUT', `/businesses/${created.json().id}/program`, { token, payload: valid });
  expect(res.statusCode).toBe(200);
});

test.each([
  { stampsRequired: 1 },
  { stampsRequired: 21 },
  { welcomeBonus: 3 },
  { welcomeBonus: -1 },
  { stampsRequired: 3, welcomeBonus: 2 },
  { stampsRequired: 2, welcomeBonus: 1 },
  { rewardTextRu: '' },
  { stampsRequired: 2.5 },
  { stampName: '' },
  { stampName: 'x'.repeat(31) },
  { rewardTextRo: 'x'.repeat(121) },
  { stampName: '   ' },
  { rewardTextRo: ' \t ' },
])('rejects %o', async (patch) => {
  const { put, get } = await setup();
  const res = await put({ ...valid, ...patch });
  expect(res.statusCode).toBe(400);
  expect(res.json()).toEqual({ error: 'validation' });
  expect((await get()).json()).toEqual({ error: 'no_program' });
});

test('accepts the bounds', async () => {
  const { put } = await setup();
  const low = { stampName: 'x', stampsRequired: 2, rewardTextRo: 'r', rewardTextRu: 'r', rewardTextEn: null, welcomeBonus: 0 };
  expect((await put(low)).statusCode).toBe(200);
  const high = { stampName: 'x'.repeat(30), stampsRequired: 20, rewardTextRo: 'r'.repeat(120), rewardTextRu: 'r'.repeat(120), rewardTextEn: 'r'.repeat(80), welcomeBonus: 2 };
  expect((await put(high)).json()).toEqual(high);
});

test('text fields are trimmed', async () => {
  const { put } = await setup();
  const res = await put({ ...valid, stampName: '  cafea  ', rewardTextRo: ' O cafea gratuită ' });
  expect(res.json()).toEqual(valid);
});

test('staff can read but not change it', async () => {
  const { put, get, businessId, ownerToken } = await setup();
  await put(valid);
  await call(t.app, 'POST', `/businesses/${businessId}/staff`, { token: ownerToken, payload: { phone: '069000002' } });
  const staff = await loginAs(t.app, '069000002', 'Vlad');
  const read = await get(staff.token);
  expect(read.statusCode).toBe(200);
  expect(read.json()).toEqual(valid);
  const write = await put({ ...valid, stampsRequired: 5 }, staff.token);
  expect(write.statusCode).toBe(403);
  expect(write.json()).toEqual({ error: 'forbidden' });
  expect((await get()).json()).toEqual(valid);
});

test('outsiders and anonymous callers are refused; bad ids are 404', async () => {
  const { put, get, businessId } = await setup();
  const other = await loginAs(t.app, '069000003', 'Out');
  expect((await get(other.token)).statusCode).toBe(403);
  expect((await put(valid, other.token)).statusCode).toBe(403);
  expect((await call(t.app, 'GET', `/businesses/${businessId}/program`)).statusCode).toBe(401);
  expect((await call(t.app, 'GET', '/businesses/nope/program', { token: other.token })).statusCode).toBe(404);
});
