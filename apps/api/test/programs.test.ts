import { call, createApprovedBusiness, createTestApp, loginAs } from './helpers';

type T = Awaited<ReturnType<typeof createTestApp>>;
let t: T;

beforeEach(async () => {
  t = await createTestApp();
});

const stamps = {
  enabled: true,
  stampName: 'cafea',
  stampsRequired: 10,
  rewardTextRo: 'O cafea gratuită',
  rewardTextRu: 'Бесплатный кофе',
  rewardTextEn: 'A free coffee',
  welcomeBonus: 1,
  stampPer: 'visit',
};

const full = {
  stamps,
  discount: {
    enabled: true,
    levels: [
      { spendMinor: 100000, percent: 3 },
      { spendMinor: 500000, percent: 5 },
      { spendMinor: 1000000, percent: 10 },
    ],
    validityMonths: 12,
  },
  points: { enabled: true, percent: 5 },
  maxBillMinor: 1000000,
  inkColor: '#7A4A2B',
};

async function setup() {
  const b = await createApprovedBusiness(t.app, '069000001');
  const url = `/businesses/${b.businessId}/programs`;
  const put = (payload: unknown, token = b.ownerToken) => call(t.app, 'PUT', url, { token, payload });
  const get = (token = b.ownerToken) => call(t.app, 'GET', url, { token });
  return { ...b, put, get };
}

test('owner saves all three programmes and reads them back unchanged', async () => {
  const { put, get } = await setup();
  const saved = await put(full);
  expect(saved.statusCode).toBe(200);
  expect(saved.json()).toEqual(full);
  expect((await get()).json()).toEqual(full);
});

test('a business with nothing saved reads null parts, the default bill ceiling and no ink', async () => {
  const { get } = await setup();
  expect((await get()).json()).toEqual({
    stamps: null,
    discount: null,
    points: null,
    maxBillMinor: 1000000,
    inkColor: null,
  });
});

test('staff can read programmes but not save them', async () => {
  const { put, get, businessId, ownerToken } = await setup();
  await put(full);
  const staff = await loginAs(t.app, '069000002', 'Staff');
  const invited = await call(t.app, 'POST', `/businesses/${businessId}/staff`, {
    token: ownerToken,
    payload: { phone: '069000002' },
  });
  expect(invited.statusCode).toBe(201);
  expect((await get(staff.token)).json()).toEqual(full);
  const denied = await put(full, staff.token);
  expect(denied.statusCode).toBe(403);
  expect(denied.json().error).toBe('forbidden');
});

test('sending discount: null switches an existing discount programme off and keeps its levels', async () => {
  const { put, get } = await setup();
  await put(full);
  const saved = await put({ ...full, discount: null, points: null, stamps: null });
  expect(saved.statusCode).toBe(200);
  const read = (await get()).json();
  expect(read.discount).toEqual({ ...full.discount, enabled: false });
  expect(read.points).toEqual({ ...full.points, enabled: false });
  expect(read.stamps).toEqual({ ...stamps, enabled: false });
  expect(saved.json()).toEqual(read);
});

test('levels out of order are refused', async () => {
  const { put } = await setup();
  const res = await put({
    ...full,
    discount: { ...full.discount, levels: [{ spendMinor: 500000, percent: 5 }, { spendMinor: 100000, percent: 3 }] },
  });
  expect(res.statusCode).toBe(400);
  expect(res.json().error).toBe('validation');
});

test('old PUT /program still sets the stamps part', async () => {
  const { businessId, ownerToken, get } = await setup();
  const { enabled: _e, stampPer: _p, ...old } = stamps;
  const res = await call(t.app, 'PUT', `/businesses/${businessId}/program`, { token: ownerToken, payload: old });
  expect(res.statusCode).toBe(200);
  expect((await get()).json().stamps).toEqual({ ...old, enabled: true, stampPer: 'visit' });
  const read = await call(t.app, 'GET', `/businesses/${businessId}/program`, { token: ownerToken });
  expect(read.json()).toEqual(old);
});

test('old PUT /program keeps the stampPer the owner chose and switches the stamps back on', async () => {
  const { put, businessId, ownerToken, get } = await setup();
  await put({ ...full, stamps: { ...stamps, stampPer: 'item', enabled: false } });
  const { enabled: _e, stampPer: _p, ...old } = stamps;
  await call(t.app, 'PUT', `/businesses/${businessId}/program`, { token: ownerToken, payload: old });
  expect((await get()).json().stamps).toMatchObject({ enabled: true, stampPer: 'item' });
});

test('an ink colour outside the set is refused', async () => {
  const { put } = await setup();
  const res = await put({ ...full, inkColor: '#123456' });
  expect(res.statusCode).toBe(400);
});

test('a bill ceiling outside the limits is refused', async () => {
  const { put } = await setup();
  expect((await put({ ...full, maxBillMinor: 99999 })).statusCode).toBe(400);
  expect((await put({ ...full, maxBillMinor: 10000001 })).statusCode).toBe(400);
});
