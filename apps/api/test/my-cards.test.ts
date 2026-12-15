import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { businesses, cards, stampEvents } from '../src/db/schema';
import {
  addStaff,
  call,
  createApprovedBusiness,
  createTestApp,
  loginAs,
  redeem,
  setProgram,
  stamp,
  undo,
} from './helpers';

type T = Awaited<ReturnType<typeof createTestApp>>;
type Shop = { businessId: string; locationId: string; staffToken: string };
let t: T;
let a: Shop;
let b: Shop;
let c: Shop;
let customer: { token: string; userId: string };

async function shop(ownerPhone: string, staffPhone: string, name: string, program: Parameters<typeof setProgram>[3]) {
  const biz = await createApprovedBusiness(t.app, ownerPhone);
  await t.db.update(businesses).set({ name }).where(eq(businesses.id, biz.businessId));
  await setProgram(t.app, biz.ownerToken, biz.businessId, program);
  const staff = await addStaff(t.app, biz.ownerToken, biz.businessId, staffPhone);
  return { businessId: biz.businessId, locationId: biz.locationId, staffToken: staff.token };
}

const stampAt = async (s: Shop, amount = 1, advance = true) => {
  if (advance) t.clock.advance(121);
  const res = await stamp(t.app, s.staffToken, s.businessId, { customerId: customer.userId, locationId: s.locationId, amount });
  if (res.statusCode !== 200) throw new Error(`stamp failed: ${res.body}`);
  return res.json();
};
const getCards = (token = customer.token) => call(t.app, 'GET', '/me/cards', { token });

beforeEach(async () => {
  t = await createTestApp();
  a = await shop('069000001', '069000002', 'A', { stampsRequired: 10, stampName: 'cafea' });
  // Ruling 10: a card of 3 is ready after 2 stamps (with 2, every single stamp would complete one).
  b = await shop('069000003', '069000004', 'B', { stampsRequired: 3, stampName: 'pizza' });
  c = await shop('069000005', '069000006', 'C', { stampsRequired: 3 });
  customer = await loginAs(t.app, '069555555', 'Ion');
});

test('requires a login', async () => expect((await call(t.app, 'GET', '/me/cards')).statusCode).toBe(401));

test('empty for a new customer', async () => {
  const res = await getCards();
  expect(res.statusCode).toBe(200);
  expect(res.json()).toEqual([]);
});

test('lists progress per business, ready rewards first', async () => {
  await stampAt(b, 2); // B filled earlier
  await stampAt(a, 1); // A stamped last
  const cardsList = (await getCards()).json();
  expect(cardsList.map((x: { businessName: string }) => x.businessName)).toEqual(['B', 'A']);
  expect(cardsList[0]).toMatchObject({
    businessId: b.businessId,
    category: 'coffee',
    stampName: 'pizza',
    progress: { stamps: 0, target: 3, readyRewards: 1 },
    rewardTextRo: expect.any(String),
    rewardTextRu: expect.any(String),
    rewardTextEn: null,
  });
  expect(cardsList[1]).toMatchObject({ businessId: a.businessId, stampName: 'cafea', progress: { stamps: 1, target: 10, readyRewards: 0 } });
  expect(new Date(cardsList[1].lastStampAt).toISOString()).toBe(cardsList[1].lastStampAt);
  expect(cardsList[1].lastStampAt > cardsList[0].lastStampAt).toBe(true);
});

test('without ready rewards the newest stamp comes first, ties by name', async () => {
  await stampAt(a);
  await stampAt(c);
  await stampAt(b);
  expect((await getCards()).json().map((x: { businessName: string }) => x.businessName)).toEqual(['B', 'C', 'A']);
});

test('equal lastStampAt falls back to the business name', async () => {
  await stampAt(c);
  await stampAt(b, 1, false); // same instant at another business
  await stampAt(a, 1, false);
  expect((await getCards()).json().map((x: { businessName: string }) => x.businessName)).toEqual(['A', 'B', 'C']);
});

test('a business where every card is redeemed shows 0/target', async () => {
  await stampAt(b, 2);
  const res = await redeem(t.app, b.staffToken, b.businessId, { customerId: customer.userId, locationId: b.locationId });
  expect(res.statusCode).toBe(200);
  const [entry] = (await getCards()).json();
  expect(entry).toMatchObject({ businessId: b.businessId, progress: { stamps: 0, target: 3, readyRewards: 0 } });
});

test('matches the numbers staff see in the lookup', async () => {
  await stampAt(a, 3);
  const me = (await call(t.app, 'GET', '/me', { token: customer.token })).json().user;
  const looked = await call(t.app, 'POST', `/businesses/${a.businessId}/lookup`, { token: a.staffToken, payload: { qr: me.qr } });
  expect((await getCards()).json()[0].progress).toEqual(looked.json().progress);
});

test('a suspended business is hidden', async () => {
  await stampAt(a);
  await t.db.update(businesses).set({ status: 'suspended' }).where(eq(businesses.id, a.businessId));
  expect((await getCards()).json()).toEqual([]);
});

test('a business without a program row is left out, not a 500', async () => {
  await stampAt(a);
  await t.db.execute(sql`delete from stamp_programs where business_id = ${a.businessId}`);
  const res = await getCards();
  expect(res.statusCode).toBe(200);
  expect(res.json()).toEqual([]);
});

test("another customer's cards are not returned", async () => {
  await stampAt(a);
  const other = await loginAs(t.app, '069666666', 'Maria');
  expect((await getCards(other.token)).json()).toEqual([]);
});

test('after the only stamp is undone the business disappears', async () => {
  const stamped = await stampAt(a);
  expect((await getCards()).json()).toHaveLength(1);
  expect((await undo(t.app, a.staffToken, a.businessId, stamped.eventId)).statusCode).toBe(200);
  expect((await getCards()).json()).toEqual([]);
});

test('lastStampAt ignores undone stamps; falls back to the card creation time', async () => {
  await stampAt(a);
  const second = await stampAt(a);
  expect((await undo(t.app, a.staffToken, a.businessId, second.eventId)).statusCode).toBe(200);
  const [entry] = (await getCards()).json();
  expect(entry.progress.stamps).toBe(1);
  expect(entry.lastStampAt).toBe((await stampTimes(a.businessId))[0]);

  // Every stamp undone but a card row remains: a leftover redeemed card.
  await t.db.insert(cards).values({ userId: customer.userId, businessId: c.businessId, target: 3, status: 'redeemed', createdAt: new Date('2026-12-01T00:00:00Z') });
  const cEntry = (await getCards()).json().find((x: { businessId: string }) => x.businessId === c.businessId);
  expect(cEntry.lastStampAt).toBe('2026-12-01T00:00:00.000Z');
  expect(cEntry.progress).toEqual({ stamps: 0, target: 3, readyRewards: 0 });
});

async function stampTimes(businessId: string): Promise<string[]> {
  const rows = await t.db
    .select({ at: stampEvents.createdAt })
    .from(stampEvents)
    .where(and(eq(stampEvents.businessId, businessId), eq(stampEvents.type, 'stamp'), isNull(stampEvents.undoneAt)))
    .orderBy(asc(stampEvents.createdAt));
  return rows.map((r) => r.at.toISOString());
}
