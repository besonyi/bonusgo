import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { and, asc, eq, sql } from 'drizzle-orm';
import { cards, rewardWallets, stampEvents } from '../src/db/schema';
import {
  addStaff,
  call,
  createApprovedBusiness,
  createTestApp,
  loginAs,
  lookup as lookupAs,
  redeem as redeemAs,
  stamp as stampAs,
  undo as undoAs,
} from './helpers';

type T = Awaited<ReturnType<typeof createTestApp>>;
type Who = { token: string; userId: string };
let t: T;

/** The statements of one migration file, as drizzle's migrator splits them. */
function migrationStatements(file: string): string[] {
  const path = fileURLToPath(new URL(`../drizzle/${file}`, import.meta.url));
  return readFileSync(path, 'utf8')
    .split('--> statement-breakpoint')
    .map((part) =>
      part
        .split('\n')
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n')
        .trim(),
    )
    .filter(Boolean);
}

describe('ruling 17: the migration to "ready after N − 1 stamps"', () => {
  beforeEach(async () => {
    t = await createTestApp();
  });

  test('marks in-progress cards with stamps ≥ target − 1 as ready and leaves every other card alone', async () => {
    const { businessId } = await createApprovedBusiness(t.app, '069000001');
    const customers = await Promise.all(['069555551', '069555552', '069555553', '069555554', '069555555'].map((p) => loginAs(t.app, p)));
    const seed = [
      { name: 'active 8/10', userId: customers[0].userId, stamps: 8, target: 10, status: 'active' as const },
      { name: 'active 9/10', userId: customers[1].userId, stamps: 9, target: 10, status: 'active' as const },
      { name: 'active 10/10', userId: customers[2].userId, stamps: 10, target: 10, status: 'active' as const },
      { name: 'active 1/2', userId: customers[3].userId, stamps: 1, target: 2, status: 'active' as const },
      { name: 'active 0/2', userId: customers[4].userId, stamps: 0, target: 2, status: 'active' as const },
      { name: 'ready 10/10', userId: customers[0].userId, stamps: 10, target: 10, status: 'ready' as const },
      { name: 'redeemed 9/10', userId: customers[0].userId, stamps: 9, target: 10, status: 'redeemed' as const },
    ];
    const ids = new Map<string, string>();
    for (const [i, c] of seed.entries()) {
      const [row] = await t.db
        .insert(cards)
        .values({ userId: c.userId, businessId, stamps: c.stamps, target: c.target, status: c.status, createdAt: new Date(1_000 * i) })
        .returning({ id: cards.id });
      ids.set(c.name, row.id);
    }

    const statements = migrationStatements('0004_ready_after_n_minus_one.sql');
    expect(statements.length).toBeGreaterThan(0);
    for (const statement of statements) await t.db.execute(sql.raw(statement));

    const rows = await t.db.select().from(cards).where(eq(cards.businessId, businessId)).orderBy(asc(cards.createdAt));
    const status = (name: string) => rows.find((r) => r.id === ids.get(name))!;
    expect(status('active 8/10')).toMatchObject({ status: 'active', stamps: 8 });
    expect(status('active 9/10')).toMatchObject({ status: 'ready', stamps: 9 });
    expect(status('active 10/10')).toMatchObject({ status: 'ready', stamps: 10 });
    expect(status('active 1/2')).toMatchObject({ status: 'ready', stamps: 1 });
    expect(status('active 0/2')).toMatchObject({ status: 'active', stamps: 0 });
    expect(status('ready 10/10')).toMatchObject({ status: 'ready', stamps: 10, redeemedAt: null });
    expect(status('redeemed 9/10')).toMatchObject({ status: 'redeemed', stamps: 9 });
  });
});

const STAMPS = {
  enabled: true,
  stampName: 'cafea',
  stampsRequired: 10,
  rewardTextRo: 'O cafea gratuită',
  rewardTextRu: 'Бесплатный кофе',
  rewardTextEn: 'A free coffee',
  welcomeBonus: 0,
  stampPer: 'visit' as 'visit' | 'item',
};
const DISCOUNT = {
  enabled: true,
  levels: [
    { spendMinor: 100_000, percent: 3 },
    { spendMinor: 1_000_000, percent: 5 },
  ],
  validityMonths: null,
};
const POINTS = { enabled: true, percent: 5 };
const ALL = { stamps: STAMPS, discount: DISCOUNT, points: POINTS, maxBillMinor: 1_000_000, inkColor: null };

describe('visits', () => {
  let businessId: string;
  let locationId: string;
  let ownerToken: string;
  let staff: Who;
  let staff2: Who;
  let customer: Who & { qr: string };

  async function setup(programs: unknown = ALL, config: Parameters<typeof createTestApp>[0] = {}) {
    t = await createTestApp(config);
    const b = await createApprovedBusiness(t.app, '069000001');
    businessId = b.businessId;
    locationId = b.locationId;
    ownerToken = b.ownerToken;
    await setPrograms(programs);
    staff = await addStaff(t.app, ownerToken, businessId, '069000002', 'Vlad');
    staff2 = await addStaff(t.app, ownerToken, businessId, '069000003', 'Dan');
    const c = await loginAs(t.app, '069555123', 'Ion');
    customer = { ...c, qr: (await call(t.app, 'GET', '/me', { token: c.token })).json().user.qr };
  }

  async function setPrograms(programs: unknown) {
    const res = await call(t.app, 'PUT', `/businesses/${businessId}/programs`, { token: ownerToken, payload: programs });
    if (res.statusCode !== 200) throw new Error(`set programs failed: ${res.body}`);
  }

  const visit = (body: { stamps?: number; billMinor?: number; pointsToUse?: number; idempotencyKey?: string; customerId?: string }, who: Who = staff) =>
    call(t.app, 'POST', `/businesses/${businessId}/visits`, {
      token: who.token,
      payload: { customerId: customer.userId, locationId, idempotencyKey: randomUUID(), stamps: 0, ...body },
    });
  /** A visit after the cooldown has passed; throws unless it succeeds. */
  async function visitOk(body: Parameters<typeof visit>[0], who: Who = staff) {
    t.clock.advance(121);
    const res = await visit(body, who);
    if (res.statusCode !== 200) throw new Error(`visit failed: ${res.body}`);
    return res.json();
  }
  const wallet = async () => {
    const [row] = await t.db
      .select()
      .from(rewardWallets)
      .where(and(eq(rewardWallets.businessId, businessId), eq(rewardWallets.userId, customer.userId)));
    return row;
  };
  const events = () => t.db.select().from(stampEvents).orderBy(asc(stampEvents.createdAt), asc(stampEvents.id));
  const lookup = async () => (await lookupAs(t.app, staff.token, businessId, { qr: customer.qr })).json();
  const undo = (eventId: string, who: Who = staff) => undoAs(t.app, who.token, businessId, eventId);

  test('a purchase with a 3 % discount returns the receipt and new spend', async () => {
    await setup();
    const first = await visitOk({ billMinor: 320_000 });
    expect(first.receipt).toEqual({ billMinor: 320_000, discountPercent: 0, discountMinor: 0, pointsUsed: 0, payMinor: 320_000, pointsEarned: 160 });
    const res = await visitOk({ billMinor: 45_000 });
    expect(res.receipt).toEqual({ billMinor: 45_000, discountPercent: 3, discountMinor: 1_350, pointsUsed: 0, payMinor: 43_650, pointsEarned: 21 });
    expect(res.summary.discount).toMatchObject({ enabled: true, percent: 3, spentMinor: 365_000, nextLevel: { spendMinor: 1_000_000, percent: 5 } });
    expect(res.summary.points).toEqual({ enabled: true, balance: 181, percent: 5 });
    expect(res.rewardEarned).toBe(false);
    const row = (await events()).at(-1)!;
    expect(row).toMatchObject({ type: 'visit', amount: 0, billMinor: 45_000, discountMinor: 1_350, pointsUsed: 0, pointsEarned: 21, deltas: [] });
  });

  test('one visit gives a stamp and records the purchase', async () => {
    await setup();
    const res = await visit({ stamps: 1, billMinor: 45_000 });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.summary.stamps).toMatchObject({ enabled: true, stampName: 'cafea', progress: { stamps: 1, target: 10, readyRewards: 0 } });
    expect(body.receipt).toEqual({ billMinor: 45_000, discountPercent: 0, discountMinor: 0, pointsUsed: 0, payMinor: 45_000, pointsEarned: 22 });
    expect(body.undoUntil).toBe(new Date(t.clock.now().getTime() + 600_000).toISOString());
    const rows = await events();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: body.eventId,
      type: 'visit',
      amount: 1,
      bonus: 0,
      staffId: staff.userId,
      locationId,
      customerId: customer.userId,
      businessId,
      createdAt: t.clock.now(),
      billMinor: 45_000,
      walletDelta: { created: true, before: null, after: { spentMinor: 45_000, points: 22, lastPurchaseAt: t.clock.now().toISOString() } },
    });
    expect(rows[0].deltas).toMatchObject([{ created: true, stampsAfter: 1, statusAfter: 'active' }]);
    expect(await wallet()).toMatchObject({ spentMinor: 45_000, points: 22, lastPurchaseAt: t.clock.now() });
  });

  test('the welcome bonus comes with the first stamps, not with a purchase alone', async () => {
    await setup({ ...ALL, stamps: { ...STAMPS, welcomeBonus: 1 } });
    await visitOk({ billMinor: 10_000 });
    const res = await visitOk({ stamps: 1 });
    expect(res.summary.stamps.progress).toEqual({ stamps: 2, target: 10, readyRewards: 0 });
    expect(res.receipt).toBeNull();
    expect((await events()).map((e) => e.bonus)).toEqual([0, 1]);
  });

  test('paying with points', async () => {
    await setup();
    await visitOk({ billMinor: 320_000 }); // 160 points
    const res = await visitOk({ billMinor: 45_000, pointsToUse: 100 });
    expect(res.receipt).toEqual({ billMinor: 45_000, discountPercent: 3, discountMinor: 1_350, pointsUsed: 100, payMinor: 33_650, pointsEarned: 16 });
    expect(res.summary.points.balance).toBe(76);
    expect((await wallet()).points).toBe(76);
  });

  test('more points than the balance', async () => {
    await setup();
    await visitOk({ billMinor: 320_000 }); // 160 points
    t.clock.advance(121);
    const res = await visit({ billMinor: 45_000, pointsToUse: 161 });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'not_enough_points' });
    expect((await wallet()).points).toBe(160);
    expect(await events()).toHaveLength(1);
  });

  test('bill over the ceiling', async () => {
    await setup();
    const res = await visit({ stamps: 1, billMinor: 1_000_001 });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'bill_too_high', maxBillMinor: 1_000_000 });
    expect((await visit({ billMinor: 1_000_000 })).statusCode).toBe(200);
    expect(await events()).toHaveLength(1);
  });

  test('stamps when the stamp programme is off', async () => {
    await setup({ ...ALL, stamps: { ...STAMPS, enabled: false } });
    const res = await visit({ stamps: 1, billMinor: 10_000 });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'program_off' });
    expect(await events()).toHaveLength(0);
    expect(await wallet()).toBeUndefined();
    // A purchase alone still works, and the summary still shows the stamps part as off.
    const ok = await visit({ billMinor: 10_000 });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().summary.stamps).toMatchObject({ enabled: false });
  });

  test('POST /stamps is refused when the stamp programme is off, and nothing is recorded', async () => {
    await setup({ ...ALL, stamps: { ...STAMPS, enabled: false } });
    const res = await stampAs(t.app, staff.token, businessId, { customerId: customer.userId, locationId });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'program_off' });
    expect(await events()).toHaveLength(0);
    expect(await t.db.select().from(cards).where(eq(cards.userId, customer.userId))).toHaveLength(0);
  });

  test('with the stamp programme switched off a ready reward can still be redeemed and the redemption undone', async () => {
    await setup();
    for (let i = 0; i < 9; i++) await visitOk({ stamps: 1 });
    await setPrograms({ ...ALL, stamps: { ...STAMPS, enabled: false } });
    t.clock.advance(5); // a distinct instant, so the undo is not refused as ambiguous
    const redeemed = await redeemAs(t.app, staff.token, businessId, { customerId: customer.userId, locationId });
    expect(redeemed.statusCode).toBe(200);
    expect(redeemed.json().progress).toEqual({ stamps: 0, target: 10, readyRewards: 0 });
    const undone = await undo(redeemed.json().eventId);
    expect(undone.statusCode).toBe(200);
    expect(undone.json()).toMatchObject({ progress: { stamps: 0, target: 10, readyRewards: 1 }, summary: { stamps: { enabled: false } } });
  });

  test('a bill at a shop with neither discount nor points is program_off; stamps alone still work', async () => {
    await setup({ ...ALL, discount: null, points: null });
    const res = await visit({ stamps: 1, billMinor: 10_000 });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'program_off' });
    const ok = await visit({ stamps: 1 });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ receipt: null, summary: { discount: null, points: null } });
  });

  test('a switched-off discount still applies and spend stops growing', async () => {
    await setup();
    await visitOk({ billMinor: 320_000 });
    await setPrograms({ ...ALL, discount: { ...DISCOUNT, enabled: false } });
    const res = await visitOk({ billMinor: 45_000 });
    expect(res.receipt.discountMinor).toBe(1_350);
    expect(res.summary.discount).toMatchObject({ enabled: false, percent: 3, spentMinor: 320_000 });
  });

  describe('the cooldown is per kind: stamps and bills', () => {
    test('a stamp, then a bill inside the window: the bill is recorded', async () => {
      await setup();
      const stamped = await visit({ stamps: 1 });
      expect(stamped.statusCode).toBe(200);
      expect(stamped.json()).toMatchObject({ cooldownSecondsLeft: 120, billCooldownSecondsLeft: 0 });
      t.clock.advance(10);
      expect(await lookup()).toMatchObject({ cooldownSecondsLeft: 110, billCooldownSecondsLeft: 0 });
      const billed = await visit({ billMinor: 45_000 });
      expect(billed.statusCode).toBe(200);
      expect(billed.json().receipt).toMatchObject({ billMinor: 45_000, payMinor: 45_000 });
      expect(billed.json()).toMatchObject({ cooldownSecondsLeft: 110, billCooldownSecondsLeft: 120 });
      expect((await events()).map((e) => [e.amount, e.billMinor])).toEqual([
        [1, null],
        [0, 45_000],
      ]);
    });

    test('a bill, then a bill inside the window: 429 for the bill; a stamp still goes through', async () => {
      await setup();
      expect((await visit({ billMinor: 10_000 })).statusCode).toBe(200);
      t.clock.advance(30);
      const res = await visit({ billMinor: 20_000 });
      expect(res.statusCode).toBe(429);
      expect(res.json()).toEqual({ error: 'cooldown', retryAfterSeconds: 90, kind: 'bill' });
      expect(await lookup()).toMatchObject({ cooldownSecondsLeft: 0, billCooldownSecondsLeft: 90 });
      const stamped = await stampAs(t.app, staff.token, businessId, { customerId: customer.userId, locationId });
      expect(stamped.statusCode).toBe(200);
      expect(await events()).toHaveLength(2);
    });

    test('a stamp, then a stamp inside the window: 429 for the stamps, by visit and by /stamps', async () => {
      await setup();
      expect((await visit({ stamps: 1 })).statusCode).toBe(200);
      t.clock.advance(30);
      const res = await visit({ stamps: 1 });
      expect(res.statusCode).toBe(429);
      expect(res.json()).toEqual({ error: 'cooldown', retryAfterSeconds: 90, kind: 'stamps' });
      const stamped = await stampAs(t.app, staff.token, businessId, { customerId: customer.userId, locationId });
      expect(stamped.json()).toEqual({ error: 'cooldown', retryAfterSeconds: 90, kind: 'stamps' });
      expect(await events()).toHaveLength(1);
    });

    test('a bill with stamps while only the stamps cool is refused for the stamps, and nothing is recorded', async () => {
      await setup();
      expect((await visit({ stamps: 1 })).statusCode).toBe(200);
      t.clock.advance(5);
      const res = await visit({ stamps: 1, billMinor: 45_000 });
      expect(res.statusCode).toBe(429);
      expect(res.json()).toEqual({ error: 'cooldown', retryAfterSeconds: 115, kind: 'stamps' });
      expect(await events()).toHaveLength(1);
      expect(await wallet()).toBeUndefined();
      // The same bill with no stamps goes through.
      expect((await visit({ stamps: 0, billMinor: 45_000 })).statusCode).toBe(200);
    });

    test('when both cool, the refusal names the bill', async () => {
      await setup();
      expect((await visit({ stamps: 1, billMinor: 45_000 })).statusCode).toBe(200);
      t.clock.advance(20);
      expect((await visit({ stamps: 1, billMinor: 10_000 })).json()).toEqual({ error: 'cooldown', retryAfterSeconds: 100, kind: 'bill' });
      expect(await lookup()).toMatchObject({ cooldownSecondsLeft: 100, billCooldownSecondsLeft: 100 });
    });

    test('undo clears the matching cooldown only', async () => {
      await setup();
      await visit({ billMinor: 10_000 }, staff2);
      t.clock.advance(5);
      const stamped = (await visit({ stamps: 1 })).json();
      t.clock.advance(5);
      expect((await undo(stamped.eventId)).statusCode).toBe(200);
      expect(await lookup()).toMatchObject({ cooldownSecondsLeft: 0, billCooldownSecondsLeft: 110 });
      expect((await visit({ stamps: 1 })).statusCode).toBe(200);
      expect((await visit({ billMinor: 10_000 })).json()).toMatchObject({ error: 'cooldown', kind: 'bill' });
    });

    test('undo of a bill clears the bill cooldown', async () => {
      await setup();
      const billed = (await visit({ billMinor: 10_000 })).json();
      t.clock.advance(5);
      expect((await undo(billed.eventId)).statusCode).toBe(200);
      expect(await lookup()).toMatchObject({ cooldownSecondsLeft: 0, billCooldownSecondsLeft: 0 });
      expect((await visit({ billMinor: 12_000 })).statusCode).toBe(200);
    });

    test('a replayed visit reports the cooldowns as they stand now', async () => {
      await setup();
      const key = randomUUID();
      await visit({ stamps: 1, idempotencyKey: key });
      t.clock.advance(50);
      expect((await visit({ stamps: 1, idempotencyKey: key })).json()).toMatchObject({ cooldownSecondsLeft: 70, billCooldownSecondsLeft: 0 });
    });
  });

  test('same idempotency key twice records once and returns the same receipt', async () => {
    await setup();
    const key = randomUUID();
    const a = await visit({ stamps: 1, billMinor: 45_000, idempotencyKey: key });
    t.clock.advance(300);
    const b = await visit({ stamps: 1, billMinor: 45_000, idempotencyKey: key });
    expect(b.statusCode).toBe(200);
    // The same visit; only the cooldowns are as they stand now.
    expect(b.json()).toEqual({ ...a.json(), cooldownSecondsLeft: 0, billCooldownSecondsLeft: 0 });
    expect(a.json()).toMatchObject({ cooldownSecondsLeft: 120, billCooldownSecondsLeft: 120 });
    expect(await events()).toHaveLength(1);
    expect((await wallet()).spentMinor).toBe(45_000);
    // The key belongs to a visit: a stamp under it is refused.
    const stamped = await stampAs(t.app, staff.token, businessId, { customerId: customer.userId, locationId, idempotencyKey: key });
    expect(stamped.json()).toEqual({ error: 'validation' });
  });

  test('a replay returns the recorded receipt with the current summary', async () => {
    await setup();
    const key = randomUUID();
    const a = (await visitOk({ billMinor: 320_000, idempotencyKey: key })).receipt;
    await visitOk({ billMinor: 45_000 });
    t.clock.advance(5);
    const b = (await visit({ billMinor: 320_000, idempotencyKey: key })).json();
    expect(b.receipt).toEqual(a);
    expect(b.summary.discount.spentMinor).toBe(365_000);
    expect(await events()).toHaveLength(2);
  });

  test('two simultaneous requests with the same key record one visit', async () => {
    await setup();
    const key = randomUUID();
    const results = await Promise.all([
      visit({ billMinor: 45_000, idempotencyKey: key }),
      visit({ billMinor: 45_000, idempotencyKey: key }, staff2),
    ]);
    expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(results[0].json().eventId).toBe(results[1].json().eventId);
    expect(results[0].json().receipt).toEqual(results[1].json().receipt);
    expect(await events()).toHaveLength(1);
  });

  test('undo of the latest visit restores spend, points and lastPurchaseAt exactly', async () => {
    await setup();
    await visitOk({ billMinor: 320_000 }, staff2);
    const firstAt = t.clock.now();
    const before = await wallet();
    expect(before).toMatchObject({ spentMinor: 320_000, points: 160, lastPurchaseAt: firstAt });
    const second = await visitOk({ stamps: 2, billMinor: 45_000, pointsToUse: 100 });
    expect(await wallet()).toMatchObject({ spentMinor: 365_000, points: 76 });
    t.clock.advance(10);
    const res = await undo(second.eventId);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      progress: { stamps: 0, target: 10, readyRewards: 0 },
      summary: (await lookup()).summary,
    });
    expect(res.json().summary).toMatchObject({ discount: { spentMinor: 320_000, percent: 3 }, points: { balance: 160 } });
    expect(await wallet()).toEqual(before);
    const rows = await events();
    expect(rows.at(-1)).toMatchObject({ type: 'undo', undoesEventId: second.eventId, walletDelta: { created: false } });
    expect(rows.find((e) => e.id === second.eventId)!.undoneAt).toEqual(t.clock.now());
    expect(await t.db.select().from(cards).where(eq(cards.userId, customer.userId))).toHaveLength(0);
    // The customer can be served again at once, and the summary agrees.
    expect((await lookup()).summary).toMatchObject({ discount: { spentMinor: 320_000, percent: 3 }, points: { balance: 160 } });
    expect((await lookup()).cooldownSecondsLeft).toBe(0);
  });

  test('undo of the visit that created the wallet deletes the wallet', async () => {
    await setup();
    const res = await visit({ billMinor: 45_000 });
    expect(await wallet()).toBeDefined();
    expect((await undo(res.json().eventId)).statusCode).toBe(200);
    expect(await wallet()).toBeUndefined();
    expect((await lookup()).summary).toMatchObject({ discount: { spentMinor: 0, percent: 0 }, points: { balance: 0 } });
  });

  test('undo of a visit after a later visit for the same customer', async () => {
    await setup();
    const first = await visitOk({ billMinor: 320_000 });
    await visitOk({ billMinor: 45_000 }, staff2);
    const before = await wallet();
    const res = await undo(first.eventId);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'undo_conflict' });
    expect(await wallet()).toEqual(before);
    expect((await events()).filter((e) => e.type === 'undo')).toHaveLength(0);
  });

  test('a wallet that no longer matches the visit is an undo_conflict and nothing changes', async () => {
    await setup();
    const res = await visitOk({ stamps: 1, billMinor: 45_000 });
    await t.db.update(rewardWallets).set({ points: 999 }).where(eq(rewardWallets.userId, customer.userId));
    const undone = await undo(res.eventId);
    expect(undone.statusCode).toBe(409);
    expect(undone.json()).toEqual({ error: 'undo_conflict' });
    expect((await wallet()).points).toBe(999);
    expect((await lookup()).progress).toEqual({ stamps: 1, target: 10, readyRewards: 0 });
    expect((await events()).map((e) => [e.type, e.undoneAt])).toEqual([['visit', null]]);
  });

  test('a stamp-only visit can be undone at a shop without wallets', async () => {
    await setup({ ...ALL, discount: null, points: null });
    const res = await visitOk({ stamps: 3 });
    expect((await undo(res.eventId)).json()).toMatchObject({
      progress: { stamps: 0, target: 10, readyRewards: 0 },
      summary: { stamps: { progress: { stamps: 0, target: 10, readyRewards: 0 } }, discount: null, points: null },
    });
    expect(await t.db.select().from(cards).where(eq(cards.userId, customer.userId))).toHaveLength(0);
  });

  test('undo at a shop without a stamp programme answers with no progress and the restored summary', async () => {
    await setup({ ...ALL, stamps: null });
    await visitOk({ billMinor: 320_000 }, staff2);
    const res = await visitOk({ billMinor: 45_000, pointsToUse: 50 });
    t.clock.advance(10);
    const undone = await undo(res.eventId);
    expect(undone.statusCode).toBe(200);
    expect(undone.json()).toEqual({
      progress: null,
      summary: {
        stamps: null,
        discount: expect.objectContaining({ percent: 3, spentMinor: 320_000 }),
        points: { enabled: true, balance: 160, percent: 5 },
      },
    });
  });

  test('two simultaneous visits cannot spend the same points', async () => {
    await setup(ALL, { stampCooldownSeconds: 0 });
    await visitOk({ billMinor: 168_000 }); // 84 points
    expect((await wallet()).points).toBe(84);
    const results = await Promise.all([
      visit({ billMinor: 45_000, pointsToUse: 84 }),
      visit({ billMinor: 45_000, pointsToUse: 84 }, staff2),
    ]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.statusCode === 409)!.json()).toEqual({ error: 'not_enough_points' });
    const winner = results.find((r) => r.statusCode === 200)!.json();
    expect((await wallet()).points).toBe(winner.summary.points.balance);
    expect(winner.receipt.pointsUsed).toBe(84);
    expect(await events()).toHaveLength(2);
  });

  test('lookup shows all three parts of the summary and the phone tail', async () => {
    await setup();
    await visitOk({ stamps: 1, billMinor: 320_000 });
    t.clock.advance(121);
    expect(await lookup()).toEqual({
      customer: { id: customer.userId, firstName: 'Ion', phoneTail: '123' },
      progress: { stamps: 1, target: 10, readyRewards: 0 },
      summary: {
        stamps: {
          enabled: true,
          progress: { stamps: 1, target: 10, readyRewards: 0 },
          stampName: 'cafea',
          rewardTextRo: 'O cafea gratuită',
          rewardTextRu: 'Бесплатный кофе',
          rewardTextEn: 'A free coffee',
        },
        discount: {
          enabled: true,
          percent: 3,
          spentMinor: 320_000,
          levels: DISCOUNT.levels,
          nextLevel: { spendMinor: 1_000_000, percent: 5 },
          endsAt: null,
        },
        points: { enabled: true, balance: 160, percent: 5 },
      },
      cooldownSecondsLeft: 0,
      billCooldownSecondsLeft: 0,
    });
  });

  test('lookup at a shop with only points has no stamps progress', async () => {
    await setup({ ...ALL, stamps: null, discount: null });
    expect(await lookup()).toMatchObject({
      progress: null,
      summary: { stamps: null, discount: null, points: { enabled: true, balance: 0, percent: 5 } },
    });
    const res = await visit({ stamps: 1 });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'program_off' });
    const purchase = await visit({ billMinor: 10_000 });
    expect(purchase.statusCode).toBe(200);
    // Undo of a purchase at a shop without stamps still answers.
    expect((await undo(purchase.json().eventId)).statusCode).toBe(200);
  });

  test('with N = 10 the card is ready after 9 stamps, and redeeming starts a new card', async () => {
    await setup();
    for (let i = 1; i <= 8; i++) {
      const res = await visitOk({ stamps: 1 });
      expect(res.rewardEarned).toBe(false);
      expect(res.summary.stamps.progress).toEqual({ stamps: i, target: 10, readyRewards: 0 });
    }
    const ninth = await visitOk({ stamps: 1 });
    expect(ninth.rewardEarned).toBe(true);
    expect(ninth.summary.stamps.progress).toEqual({ stamps: 0, target: 10, readyRewards: 1 });
    const redeemed = await redeemAs(t.app, staff.token, businessId, { customerId: customer.userId, locationId });
    expect(redeemed.json().progress).toEqual({ stamps: 0, target: 10, readyRewards: 0 });
    const next = await visitOk({ stamps: 1 });
    expect(next.summary.stamps.progress).toEqual({ stamps: 1, target: 10, readyRewards: 0 });
    expect((await t.db.select().from(cards).where(eq(cards.userId, customer.userId))).map((c) => c.status).sort()).toEqual(['active', 'redeemed']);
  });

  test('per-item programme accepts 3 stamps in one visit; per-visit programme also accepts a correction of up to 5', async () => {
    await setup({ ...ALL, stamps: { ...STAMPS, stampPer: 'item' } });
    expect((await visitOk({ stamps: 3 })).summary.stamps.progress).toEqual({ stamps: 3, target: 10, readyRewards: 0 });
    await setPrograms({ ...ALL, stamps: { ...STAMPS, stampPer: 'visit' } });
    expect((await visitOk({ stamps: 5 })).summary.stamps.progress).toEqual({ stamps: 8, target: 10, readyRewards: 0 });
    t.clock.advance(121);
    expect((await visit({ stamps: 6 })).json()).toEqual({ error: 'validation' });
  });

  test('visits need staff of an approved business, and a valid body', async () => {
    await setup();
    const outsider = await loginAs(t.app, '069000009', 'Out');
    expect((await visit({ stamps: 1 }, outsider)).json()).toEqual({ error: 'forbidden' });
    expect((await visit({ stamps: 0 })).json()).toEqual({ error: 'validation' });
    expect((await visit({ stamps: 1, pointsToUse: 3 })).json()).toEqual({ error: 'validation' });
    expect((await visit({ stamps: 1, customerId: staff.userId })).json()).toEqual({ error: 'self_stamp_forbidden' });
    expect(await events()).toHaveLength(0);
  });
});
