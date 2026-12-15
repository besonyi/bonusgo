import { and, eq } from 'drizzle-orm';
import { vi } from 'vitest';
import { CATEGORY_INK } from '@bonusgo/shared';
import { businesses, stampEvents } from '../src/db/schema';
import { addStaff, call, createApprovedBusiness, createTestApp, loginAs, redeem, stamp, undo } from './helpers';

type T = Awaited<ReturnType<typeof createTestApp>>;
type Shop = { businessId: string; locationId: string; ownerToken: string; staffToken: string };
let t: T;
let customer: { token: string; userId: string };
let phoneN = 0;

const STAMPS = {
  enabled: true,
  stampName: 'cafea',
  stampsRequired: 3,
  rewardTextRo: 'O cafea gratuită',
  rewardTextRu: 'Бесплатный кофе',
  rewardTextEn: 'A free coffee',
  welcomeBonus: 0,
  stampPer: 'visit',
};
const DISCOUNT = { enabled: true, levels: [{ spendMinor: 100_000, percent: 3 }], validityMonths: null };

async function shop(name: string, programs: { stamps?: unknown; discount?: unknown; inkColor?: string | null } = { stamps: STAMPS }): Promise<Shop> {
  const n = ++phoneN;
  const biz = await createApprovedBusiness(t.app, `0690${String(n).padStart(2, '0')}001`);
  await t.db.update(businesses).set({ name }).where(eq(businesses.id, biz.businessId));
  const res = await call(t.app, 'PUT', `/businesses/${biz.businessId}/programs`, {
    token: biz.ownerToken,
    payload: { stamps: null, discount: null, points: null, maxBillMinor: 1_000_000, inkColor: null, ...programs },
  });
  if (res.statusCode !== 200) throw new Error(`programs failed: ${res.body}`);
  const staff = await addStaff(t.app, biz.ownerToken, biz.businessId, `0691${String(n).padStart(2, '0')}001`);
  return { ...biz, staffToken: staff.token };
}

async function stampAt(s: Shop, amount = 1) {
  t.clock.advance(121);
  const res = await stamp(t.app, s.staffToken, s.businessId, { customerId: customer.userId, locationId: s.locationId, amount });
  if (res.statusCode !== 200) throw new Error(`stamp failed: ${res.body}`);
  return res.json();
}
async function purchaseAt(s: Shop, billMinor: number) {
  t.clock.advance(121);
  const res = await call(t.app, 'POST', `/businesses/${s.businessId}/visits`, {
    token: s.staffToken,
    payload: { customerId: customer.userId, locationId: s.locationId, idempotencyKey: crypto.randomUUID(), stamps: 0, billMinor, pointsToUse: 0 },
  });
  if (res.statusCode !== 200) throw new Error(`visit failed: ${res.body}`);
  return res.json();
}
async function redeemAt(s: Shop) {
  t.clock.advance(121);
  const res = await redeem(t.app, s.staffToken, s.businessId, { customerId: customer.userId, locationId: s.locationId });
  if (res.statusCode !== 200) throw new Error(`redeem failed: ${res.body}`);
  return res.json();
}
const shopCards = (token = customer.token) => call(t.app, 'GET', '/me/shop-cards', { token });
const names = (res: { json(): { businessName: string }[] }) => res.json().map((c) => c.businessName);

beforeEach(async () => {
  t = await createTestApp();
  phoneN = 0;
  customer = await loginAs(t.app, '069555555', 'Ion');
});

test('requires a login', async () => {
  expect((await call(t.app, 'GET', '/me/shop-cards')).statusCode).toBe(401);
  expect((await call(t.app, 'GET', '/me/rewards/history')).statusCode).toBe(401);
});

test('a customer with stamps at one shop and a discount at another gets two shop cards', async () => {
  const a = await shop('A', { stamps: STAMPS });
  const b = await shop('B', { discount: DISCOUNT });
  await stampAt(a);
  await purchaseAt(b, 150_000);
  const res = await shopCards();
  expect(res.statusCode).toBe(200);
  const list = res.json();
  expect(list).toHaveLength(2);
  const byName = Object.fromEntries(list.map((c: { businessName: string }) => [c.businessName, c]));
  expect(byName.A.businessId).toBe(a.businessId);
  expect(byName.A.summary.stamps.progress.stamps).toBe(1);
  expect(byName.A.summary.discount).toBeNull();
  expect(byName.B.summary.stamps).toBeNull();
  expect(byName.B.summary.discount).toMatchObject({ percent: 3, spentMinor: 150_000 });
  expect(typeof byName.A.lastActivityAt).toBe('string');
});

test('ink colour falls back to the category colour', async () => {
  const a = await shop('A');
  const b = await shop('B');
  await t.db.update(businesses).set({ category: 'barber' }).where(eq(businesses.id, a.businessId));
  await t.db.update(businesses).set({ category: 'barber', inkColor: '#B03A6E' }).where(eq(businesses.id, b.businessId));
  await stampAt(a);
  await stampAt(b);
  const list = (await shopCards()).json();
  expect(list.find((c: { businessName: string }) => c.businessName === 'A').inkColor).toBe(CATEGORY_INK.barber);
  expect(list.find((c: { businessName: string }) => c.businessName === 'B').inkColor).toBe('#B03A6E');
});

test('a ready reward sorts first, then the latest activity, then name', async () => {
  const a = await shop('A');
  const b = await shop('B');
  const c = await shop('C');
  await stampAt(b, 2); // B ready (3 stamps card is ready after 2)
  await stampAt(a);
  await stampAt(c);
  expect(names(await shopCards())).toEqual(['B', 'C', 'A']);
  await stampAt(a, 2); // A now ready and most recent
  expect(names(await shopCards())).toEqual(['A', 'B', 'C']);
});

test('a suspended business is left out', async () => {
  const a = await shop('A');
  const b = await shop('B');
  await stampAt(a);
  await stampAt(b);
  await t.db.update(businesses).set({ status: 'suspended' }).where(eq(businesses.id, a.businessId));
  expect(names(await shopCards())).toEqual(['B']);
});

test('a shop with a wallet but no card, and one with a card but no wallet, both show', async () => {
  const a = await shop('A', { discount: DISCOUNT });
  const b = await shop('B', { stamps: STAMPS });
  await purchaseAt(a, 150_000); // a wallet, no card
  await stampAt(b); // a card, no wallet
  const list = (await shopCards()).json();
  expect(names({ json: () => list }).sort()).toEqual(['A', 'B']);
});

test('a customer whose only purchase was undone has no shop card', async () => {
  const a = await shop('A', { discount: DISCOUNT });
  const bought = await purchaseAt(a, 150_000);
  expect((await shopCards()).json()).toHaveLength(1);
  const res = await undo(t.app, a.staffToken, a.businessId, bought.eventId);
  expect(res.statusCode).toBe(200);
  expect((await shopCards()).json()).toEqual([]);
});

test("another customer's shop cards are not returned", async () => {
  await stampAt(await shop('A'));
  const other = await loginAs(t.app, '069666666', 'Maria');
  expect((await shopCards(other.token)).json()).toEqual([]);
});

test('a shop where every card is redeemed shows 0 of the target and no ready reward', async () => {
  const b = await shop('B');
  await stampAt(b, 2);
  await redeemAt(b);
  const [entry] = (await shopCards()).json();
  expect(entry.summary.stamps.progress).toEqual({ stamps: 0, target: 3, readyRewards: 0 });
});

test('matches the numbers staff see in the lookup', async () => {
  const a = await shop('A');
  await stampAt(a, 2);
  const me = (await call(t.app, 'GET', '/me', { token: customer.token })).json().user;
  const looked = await call(t.app, 'POST', `/businesses/${a.businessId}/lookup`, { token: a.staffToken, payload: { code: me.memberCode } });
  expect(looked.statusCode).toBe(200);
  expect((await shopCards()).json()[0].summary).toEqual(looked.json().summary);
});

test('the number of queries does not grow with the number of shops', async () => {
  const count = async () => {
    const spy = vi.spyOn(t.app.deps.db, 'select');
    await shopCards();
    const n = spy.mock.calls.length;
    spy.mockRestore();
    return n;
  };
  const a = await shop('A');
  await stampAt(a);
  const one = await count();
  for (const name of ['B', 'C']) await stampAt(await shop(name, { stamps: STAMPS, discount: DISCOUNT }));
  expect((await shopCards()).json()).toHaveLength(3);
  expect(await count()).toBe(one);
});

describe('GET /me/rewards/history', () => {
  const history = () => call(t.app, 'GET', '/me/rewards/history', { token: customer.token });

  test('lists redemptions newest first and leaves out undone ones', async () => {
    const a = await shop('A');
    const b = await shop('B');
    await stampAt(a, 2);
    const first = await redeemAt(a);
    await stampAt(b, 2);
    const second = await redeemAt(b);
    await stampAt(a, 2);
    const third = await redeemAt(a);
    const undone = await undo(t.app, a.staffToken, a.businessId, third.eventId);
    expect(undone.statusCode).toBe(200);
    const res = await history();
    expect(res.statusCode).toBe(200);
    const list = res.json();
    expect(list.map((i: { businessName: string }) => i.businessName)).toEqual(['B', 'A']);
    expect(list[0]).toMatchObject({ businessId: b.businessId, rewardTextRo: 'O cafea gratuită', rewardTextRu: 'Бесплатный кофе', rewardTextEn: 'A free coffee' });
    expect(new Date(list[0].redeemedAt).getTime()).toBeGreaterThan(new Date(list[1].redeemedAt).getTime());
    expect(first.eventId).not.toBe(second.eventId);
  });

  test('is limited to the 20 newest', async () => {
    const a = await shop('A');
    await stampAt(a, 2);
    await redeemAt(a);
    const [ev] = await t.db.select().from(stampEvents).where(and(eq(stampEvents.type, 'redeem')));
    for (let i = 0; i < 24; i++) {
      await t.db.insert(stampEvents).values({
        ...ev,
        id: crypto.randomUUID(),
        idempotencyKey: `k${i}`,
        createdAt: new Date(ev.createdAt.getTime() + (i + 1) * 1000),
      });
    }
    const list = (await history()).json();
    expect(list).toHaveLength(20);
    expect(list[0].redeemedAt).toBe(new Date(ev.createdAt.getTime() + 24_000).toISOString());
  });
});
