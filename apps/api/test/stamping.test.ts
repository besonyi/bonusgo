import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { businesses, stampEvents, users } from '../src/db/schema';
import {
  addStaff,
  call,
  createApprovedBusiness,
  createTestApp,
  lookup as lookupAs,
  loginAs,
  redeem as redeemAs,
  setProgram,
  stamp as stampAs,
} from './helpers';

type T = Awaited<ReturnType<typeof createTestApp>>;
type Who = { token: string; userId: string };
let t: T;
let businessId: string;
let locationId: string;
let owner: Who;
let staff: Who & { membershipId: string };
let staff2: Who & { membershipId: string };
let customer: Who & { id: string; qr: string };

beforeEach(async () => {
  t = await createTestApp();
  const b = await createApprovedBusiness(t.app, '069000001');
  businessId = b.businessId;
  locationId = b.locationId;
  owner = { token: b.ownerToken, userId: '' };
  await setProgram(t.app, b.ownerToken, businessId, { stampsRequired: 10, welcomeBonus: 1 });
  staff = await addStaff(t.app, b.ownerToken, businessId, '069000002', 'Vlad');
  staff2 = await addStaff(t.app, b.ownerToken, businessId, '069000003', 'Dan');
  const c = await loginAs(t.app, '069555555', 'Ion');
  customer = { ...c, id: c.userId, qr: (await call(t.app, 'GET', '/me', { token: c.token })).json().user.qr };
});

const lookup = (body: unknown, who: Who = staff) => lookupAs(t.app, who.token, businessId, body);
const stamp = (
  body: { amount?: unknown; idempotencyKey?: string; customerId?: string; locationId?: string },
  who: Who = staff,
) => stampAs(t.app, who.token, businessId, { customerId: customer.id, locationId, ...body });

/** Events as snake_case rows, oldest first. */
async function events() {
  const rows = await t.db.select().from(stampEvents).orderBy(asc(stampEvents.createdAt), asc(stampEvents.id));
  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    amount: r.amount,
    bonus: r.bonus,
    deltas: r.deltas,
    staff_id: r.staffId,
    location_id: r.locationId,
    customer_id: r.customerId,
    business_id: r.businessId,
    created_at: r.createdAt,
  }));
}

test('lookup by QR shows name and progress', async () =>
  expect((await lookup({ qr: customer.qr })).json()).toEqual({
    customer: { id: customer.id, firstName: 'Ion', phoneTail: '555' },
    progress: { stamps: 0, target: 10, readyRewards: 0 },
    summary: {
      stamps: {
        enabled: true,
        progress: { stamps: 0, target: 10, readyRewards: 0 },
        stampName: expect.any(String),
        rewardTextRo: expect.any(String),
        rewardTextRu: expect.any(String),
        rewardTextEn: null,
      },
      discount: null,
      points: null,
    },
    cooldownSecondsLeft: 0,
    billCooldownSecondsLeft: 0,
  }));

test('lookup by phone in local format', async () => {
  const res = await lookup({ phone: '069 555 555' });
  expect(res.statusCode).toBe(200);
  expect(res.json().customer).toEqual({ id: customer.id, firstName: 'Ion', phoneTail: '555' });
  expect((await lookup({ phone: '+37369555555' })).json().customer.id).toBe(customer.id);
});

test.each([
  { qr: 'https://example.com' },
  { qr: 'bg1:' + 'A'.repeat(43) },
  { qr: '00020101021226' },
  { phone: '069999999' },
  { phone: 'abc' },
])('lookup %o → unknown_card', async (body) => {
  const res = await lookup(body);
  expect(res.statusCode).toBe(404);
  expect(res.json()).toEqual({ error: 'unknown_card' });
});

test.each([{}, { qr: 'bg1:' + 'B'.repeat(43), phone: '069555555' }, { qr: 5 }, { phone: null }])(
  'lookup body %o → validation',
  async (body) => {
    const res = await lookup(body);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'validation' });
  },
);

test('a regenerated QR makes the old one unknown', async () => {
  const regenerated = await call(t.app, 'POST', '/me/qr/regenerate', { token: customer.token });
  const old = await lookup({ qr: customer.qr });
  expect(old.statusCode).toBe(404);
  expect(old.json()).toEqual({ error: 'unknown_card' });
  const fresh = await lookup({ qr: regenerated.json().qr });
  expect(fresh.statusCode).toBe(200);
  expect(fresh.json().customer.id).toBe(customer.id);
});

test('a suspended customer is an unknown card', async () => {
  await t.db.update(users).set({ status: 'suspended' }).where(eq(users.id, customer.id));
  expect((await lookup({ qr: customer.qr })).json()).toEqual({ error: 'unknown_card' });
  const res = await stamp({ amount: 1 });
  expect(res.statusCode).toBe(404);
  expect(res.json()).toEqual({ error: 'unknown_card' });
  expect(await events()).toHaveLength(0);
});

test('stamping an unknown customer id is an unknown card', async () => {
  const res = await stamp({ amount: 1, customerId: randomUUID() });
  expect(res.statusCode).toBe(404);
  expect(res.json()).toEqual({ error: 'unknown_card' });
});

test('first stamp adds the welcome bonus and records who, where, when', async () => {
  const res = await stamp({ amount: 1 });
  expect(res.statusCode).toBe(200);
  expect(res.json().progress).toEqual({ stamps: 2, target: 10, readyRewards: 0 });
  const rows = await events();
  expect(rows).toMatchObject([
    { type: 'stamp', amount: 1, bonus: 1, staff_id: staff.userId, location_id: locationId, customer_id: customer.id, business_id: businessId },
  ]);
  expect(rows[0].created_at).toEqual(t.clock.now());
  expect(rows[0].deltas).toMatchObject([{ created: true, target: 10, stampsBefore: 0, stampsAfter: 2, statusBefore: null, statusAfter: 'active' }]);
  expect(res.json().eventId).toBe(rows[0].id);
  expect(res.json().undoUntil).toBe(new Date(t.clock.now().getTime() + 600_000).toISOString());
});

test('the owner can stamp too', async () => {
  const res = await stamp({ amount: 2 }, owner);
  expect(res.statusCode).toBe(200);
  expect(res.json().progress).toEqual({ stamps: 3, target: 10, readyRewards: 0 });
});

test('second stamp inside 120 s is refused, then allowed', async () => {
  await stamp({ amount: 1 });
  t.clock.advance(30);
  const res = await stamp({ amount: 1 });
  expect(res.statusCode).toBe(429);
  expect(res.json()).toEqual({ error: 'cooldown', retryAfterSeconds: 90, kind: 'stamps' });
  t.clock.advance(89.5);
  expect((await stamp({ amount: 1 })).json()).toEqual({ error: 'cooldown', retryAfterSeconds: 1, kind: 'stamps' });
  t.clock.advance(1.5);
  const after = await stamp({ amount: 1 });
  expect(after.statusCode).toBe(200);
  expect(after.json().progress.stamps).toBe(3); // no bonus the second time
  expect((await events()).map((e) => e.bonus)).toEqual([1, 0]);
});

test('lookup reports the cooldown', async () => {
  await stamp({ amount: 1 });
  expect((await lookup({ qr: customer.qr })).json().cooldownSecondsLeft).toBe(120);
  t.clock.advance(100.2);
  const res = (await lookup({ qr: customer.qr })).json();
  expect(res.cooldownSecondsLeft).toBe(20);
  expect(res.progress).toEqual({ stamps: 2, target: 10, readyRewards: 0 });
  t.clock.advance(20);
  expect((await lookup({ qr: customer.qr })).json().cooldownSecondsLeft).toBe(0);
});

test('the cooldown is per business', async () => {
  const other = await createApprovedBusiness(t.app, '069000004');
  await setProgram(t.app, other.ownerToken, other.businessId);
  await stamp({ amount: 1 });
  const res = await stampAs(t.app, other.ownerToken, other.businessId, { customerId: customer.id, locationId: other.locationId });
  expect(res.statusCode).toBe(200);
});

test.each([0, 6, 1.5, -1, '1', null])('amount %s is rejected', async (amount) => {
  const res = await stamp({ amount });
  expect(res.statusCode).toBe(400);
  expect(res.json()).toEqual({ error: 'validation' });
});

test.each([
  { customerId: 'nope' },
  { locationId: 'nope' },
  { idempotencyKey: 'not-a-uuid' },
])('stamp body %o is rejected', async (patch) => {
  const res = await stamp({ amount: 1, ...patch });
  expect(res.statusCode).toBe(400);
  expect(res.json()).toEqual({ error: 'validation' });
});

test('five stamps in one scan carry over into a new card', async () => {
  await setProgram(t.app, owner.token, businessId, { stampsRequired: 4, welcomeBonus: 2 });
  // 5 + bonus 2 = 7 stamps; a card of 4 is ready after 3 (ruling 10) → two ready, 1/4.
  const res = await stamp({ amount: 5 });
  expect(res.json().progress).toEqual({ stamps: 1, target: 4, readyRewards: 2 });
  t.clock.advance(121);
  expect((await lookup({ qr: customer.qr })).json().progress).toEqual({ stamps: 1, target: 4, readyRewards: 2 });
});

test('retry with the same idempotency key stamps once', async () => {
  const key = randomUUID();
  const a = await stamp({ amount: 1, idempotencyKey: key });
  t.clock.advance(5);
  const b = await stamp({ amount: 1, idempotencyKey: key });
  expect(b.statusCode).toBe(200);
  expect(b.json()).toEqual(a.json());
  expect(await events()).toHaveLength(1);
});

test('a retry after the cooldown has passed still stamps once', async () => {
  const key = randomUUID();
  const a = await stamp({ amount: 1, idempotencyKey: key });
  t.clock.advance(300);
  const b = await stamp({ amount: 1, idempotencyKey: key });
  expect(b.json()).toEqual(a.json());
  expect(await events()).toHaveLength(1);
});

test('a replay shows the current progress', async () => {
  const key = randomUUID();
  const a = await stamp({ amount: 1, idempotencyKey: key });
  t.clock.advance(121);
  await stamp({ amount: 3 });
  const b = await stamp({ amount: 1, idempotencyKey: key });
  expect(b.json()).toEqual({ eventId: a.json().eventId, undoUntil: a.json().undoUntil, progress: { stamps: 5, target: 10, readyRewards: 0 } });
});

test('the same key for another customer is rejected', async () => {
  const other = await loginAs(t.app, '069555556', 'Maria');
  const key = randomUUID();
  await stamp({ amount: 1, idempotencyKey: key });
  const res = await stamp({ amount: 1, idempotencyKey: key, customerId: other.userId });
  expect(res.statusCode).toBe(400);
  expect(res.json()).toEqual({ error: 'validation' });
  expect(await events()).toHaveLength(1);
});

test('two simultaneous requests with the same key both get the one event', async () => {
  const key = randomUUID();
  const results = await Promise.all([stamp({ amount: 1, idempotencyKey: key }), stamp({ amount: 1, idempotencyKey: key }, staff2)]);
  expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
  expect(results[0].json().eventId).toBe(results[1].json().eventId);
  expect(await events()).toHaveLength(1);
});

test('simultaneous requests with one key for two customers: one stamps, one is rejected, no 500', async () => {
  const other = await loginAs(t.app, '069555556', 'Maria');
  const key = randomUUID();
  const results = await Promise.all([
    stamp({ amount: 1, idempotencyKey: key }),
    stamp({ amount: 1, idempotencyKey: key, customerId: other.userId }, staff2),
  ]);
  expect(results.map((r) => r.statusCode).sort()).toEqual([200, 400]);
  expect(results.find((r) => r.statusCode === 400)!.json()).toEqual({ error: 'validation' });
  expect(await events()).toHaveLength(1);
});

test('two staff stamping at the same moment: one succeeds, one gets cooldown', async () => {
  const results = await Promise.all([stamp({ amount: 1 }, staff), stamp({ amount: 1 }, staff2)]);
  expect(results.map((r) => r.statusCode).sort()).toEqual([200, 429]);
  expect(results.find((r) => r.statusCode === 429)!.json()).toEqual({ error: 'cooldown', retryAfterSeconds: 120, kind: 'stamps' });
  expect(await events()).toHaveLength(1);
  t.clock.advance(121);
  expect((await lookup({ qr: customer.qr })).json().progress).toEqual({ stamps: 2, target: 10, readyRewards: 0 });
});

test('staff cannot stamp their own card', async () => {
  const qr = (await call(t.app, 'GET', '/me', { token: staff.token })).json().user.qr;
  const looked = await lookup({ qr });
  expect(looked.statusCode).toBe(403);
  expect(looked.json()).toEqual({ error: 'self_stamp_forbidden' });
  expect((await lookup({ phone: '069000002' })).json()).toEqual({ error: 'self_stamp_forbidden' });
  const stamped = await stamp({ amount: 1, customerId: staff.userId });
  expect(stamped.statusCode).toBe(403);
  expect(stamped.json()).toEqual({ error: 'self_stamp_forbidden' });
  expect(await events()).toHaveLength(0);
});

test('the owner cannot stamp their own card', async () => {
  const me = (await call(t.app, 'GET', '/me', { token: owner.token })).json().user;
  expect((await lookup({ qr: me.qr }, owner)).json()).toEqual({ error: 'self_stamp_forbidden' });
  const res = await stamp({ amount: 1, customerId: me.id }, owner);
  expect(res.statusCode).toBe(403);
  expect(res.json()).toEqual({ error: 'self_stamp_forbidden' });
});

test.each(['pending', 'rejected', 'suspended'] as const)('business %s cannot stamp', async (status) => {
  await t.db.update(businesses).set({ status }).where(eq(businesses.id, businessId));
  for (const res of [await lookup({ qr: customer.qr }), await stamp({ amount: 1 })]) {
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({ error: 'business_not_approved' });
  }
  expect(await events()).toHaveLength(0);
});

test('removed staff are refused', async () => {
  expect((await lookup({ qr: customer.qr })).statusCode).toBe(200);
  const del = await call(t.app, 'DELETE', `/businesses/${businessId}/staff/${staff.membershipId}`, { token: owner.token });
  expect(del.statusCode).toBe(204);
  for (const res of [await lookup({ qr: customer.qr }), await stamp({ amount: 1 })]) {
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({ error: 'forbidden' });
  }
  expect(await events()).toHaveLength(0);
});

test('outsiders and anonymous callers are refused; bad business ids are 404', async () => {
  const outsider = await loginAs(t.app, '069000009', 'Out');
  expect((await lookup({ qr: customer.qr }, outsider)).json()).toEqual({ error: 'forbidden' });
  expect((await stamp({ amount: 1 }, outsider)).json()).toEqual({ error: 'forbidden' });
  expect((await call(t.app, 'POST', `/businesses/${businessId}/stamps`, { payload: {} })).statusCode).toBe(401);
  expect((await call(t.app, 'POST', '/businesses/nope/lookup', { token: staff.token, payload: { qr: customer.qr } })).statusCode).toBe(404);
});

test('no program set', async () => {
  const other = await createApprovedBusiness(t.app, '069000004');
  const looked = await lookupAs(t.app, other.ownerToken, other.businessId, { qr: customer.qr });
  expect(looked.statusCode).toBe(404);
  expect(looked.json()).toEqual({ error: 'no_program' });
  const res = await stampAs(t.app, other.ownerToken, other.businessId, { customerId: customer.id, locationId: other.locationId });
  expect(res.statusCode).toBe(404);
  expect(res.json()).toEqual({ error: 'no_program' });
  expect(await events()).toHaveLength(0);
});

test('a location of another business is rejected', async () => {
  const other = await createApprovedBusiness(t.app, '069000004');
  const res = await stamp({ amount: 1, locationId: other.locationId });
  expect(res.statusCode).toBe(400);
  expect(res.json()).toEqual({ error: 'validation' });
  expect((await stamp({ amount: 1, locationId: randomUUID() })).json()).toEqual({ error: 'validation' });
  expect(await events()).toHaveLength(0);
});

test('a card in progress keeps its target after the owner changes the program', async () => {
  await stamp({ amount: 5 }); // 5 + welcome bonus 1 = 6/10
  await setProgram(t.app, owner.token, businessId, { stampsRequired: 5, welcomeBonus: 1 });
  t.clock.advance(121);
  expect((await lookup({ qr: customer.qr })).json().progress).toEqual({ stamps: 6, target: 10, readyRewards: 0 });
  expect((await stamp({ amount: 1 })).json().progress).toEqual({ stamps: 7, target: 10, readyRewards: 0 });
});

test('a stamp exactly 120 s after the previous one succeeds; at 119 s it is refused', async () => {
  await stamp({ amount: 1 });
  t.clock.advance(119);
  expect((await stamp({ amount: 1 })).json()).toEqual({ error: 'cooldown', retryAfterSeconds: 1, kind: 'stamps' });
  t.clock.advance(1);
  expect((await stamp({ amount: 1 })).statusCode).toBe(200);
});

test('a customer whose only cards are redeemed gets no welcome bonus', async () => {
  // 1 + bonus 1 fills a card of 3, which is ready after 2 stamps (ruling 10).
  await setProgram(t.app, owner.token, businessId, { stampsRequired: 3, welcomeBonus: 1 });
  expect((await stamp({ amount: 1 })).json().progress).toEqual({ stamps: 0, target: 3, readyRewards: 1 });
  expect((await redeemAs(t.app, staff.token, businessId, { customerId: customer.id, locationId })).statusCode).toBe(200);
  t.clock.advance(121);
  const res = await stamp({ amount: 1 });
  expect(res.json().progress).toEqual({ stamps: 1, target: 3, readyRewards: 0 });
  expect((await events()).filter((e) => e.type === 'stamp').map((e) => e.bonus)).toEqual([1, 0]);
});

test('phone lookups are limited to 30 per staff member per rolling hour', async () => {
  expect((await lookup({ phone: '069555555' })).statusCode).toBe(200);
  t.clock.advance(10);
  for (let i = 0; i < 29; i++) {
    // Found or not, every phone lookup counts.
    expect((await lookup({ phone: i % 2 ? '069555555' : '069999999' })).statusCode).not.toBe(429);
  }
  const limited = await lookup({ phone: '069555555' });
  expect(limited.statusCode).toBe(429);
  expect(limited.json()).toEqual({ error: 'rate_limited', retryAfterSeconds: 3590 });

  // QR lookups and other staff members are not affected.
  expect((await lookup({ qr: customer.qr })).statusCode).toBe(200);
  expect((await lookup({ phone: '069555555' }, staff2)).statusCode).toBe(200);

  t.clock.advance(3590); // the first lookup leaves the window
  expect((await lookup({ phone: '069555555' })).statusCode).toBe(200);
  expect((await lookup({ phone: '069555555' })).json()).toEqual({ error: 'rate_limited', retryAfterSeconds: 10 });
});
