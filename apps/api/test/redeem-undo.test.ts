import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { businesses, cards, locations, stampEvents } from '../src/db/schema';
import {
  addStaff,
  call,
  createApprovedBusiness,
  createTestApp,
  loginAs,
  lookup as lookupAs,
  redeem as redeemAs,
  setProgram,
  stamp as stampAs,
  undo as undoAs,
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
  const ownerMe = (await call(t.app, 'GET', '/me', { token: b.ownerToken })).json().user;
  owner = { token: b.ownerToken, userId: ownerMe.id };
  await setProgram(t.app, b.ownerToken, businessId, { stampsRequired: 3, welcomeBonus: 0 });
  staff = await addStaff(t.app, b.ownerToken, businessId, '069000002', 'Vlad');
  staff2 = await addStaff(t.app, b.ownerToken, businessId, '069000003', 'Dan');
  const c = await loginAs(t.app, '069555555', 'Ion');
  customer = { ...c, id: c.userId, qr: (await call(t.app, 'GET', '/me', { token: c.token })).json().user.qr };
});

const stamp = (body: { amount?: unknown; idempotencyKey?: string; customerId?: string } = {}, who: Who = staff) =>
  stampAs(t.app, who.token, businessId, { customerId: customer.id, locationId, ...body });
const redeem = (body: { idempotencyKey?: string; customerId?: string; locationId?: string } = {}, who: Who = staff) =>
  redeemAs(t.app, who.token, businessId, { customerId: customer.id, locationId, ...body });
const undo = (eventId: string, who: Who = staff) => undoAs(t.app, who.token, businessId, eventId);
const progress = async () => (await lookupAs(t.app, owner.token, businessId, { qr: customer.qr })).json().progress;

/**
 * Stamps n times one stamp each, with the clock moved past the cooldown before each. With
 * stampsRequired 3 a card is ready after 2 stamps (ruling 10: the third visit is the reward).
 */
async function fill(n: number, who: Who = staff) {
  for (let i = 0; i < n; i++) {
    t.clock.advance(121);
    const res = await stamp({ amount: 1 }, who);
    if (res.statusCode !== 200) throw new Error(`stamp failed: ${res.body}`);
  }
}

/** Events as snake_case rows, oldest first. */
async function events() {
  const rows = await t.db.select().from(stampEvents).orderBy(asc(stampEvents.createdAt), asc(stampEvents.id));
  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    amount: r.amount,
    deltas: r.deltas,
    staff_id: r.staffId,
    location_id: r.locationId,
    customer_id: r.customerId,
    business_id: r.businessId,
    undoes_event_id: r.undoesEventId,
    undone_at: r.undoneAt,
    idempotency_key: r.idempotencyKey,
    created_at: r.createdAt,
  }));
}

const customerCards = () =>
  t.db.select().from(cards).where(eq(cards.userId, customer.id)).orderBy(asc(cards.createdAt), asc(cards.id));

describe('redeeming', () => {
  test('redeem a ready reward', async () => {
    await fill(2);
    t.clock.advance(1);
    const res = await redeem();
    expect(res.statusCode).toBe(200);
    expect(res.json().progress).toEqual({ stamps: 0, target: 3, readyRewards: 0 });
    expect(await events()).toContainEqual(expect.objectContaining({ type: 'redeem', staff_id: staff.userId }));
  });

  test('a redemption records who, where and when, and the card gets redeemed_at', async () => {
    await fill(2);
    t.clock.advance(5);
    const res = await redeem();
    const rows = await events();
    const last = rows[rows.length - 1];
    expect(last).toMatchObject({
      id: res.json().eventId,
      type: 'redeem',
      staff_id: staff.userId,
      location_id: locationId,
      customer_id: customer.id,
      business_id: businessId,
      created_at: t.clock.now(),
    });
    expect(last.deltas).toMatchObject([{ created: false, stampsBefore: 2, stampsAfter: 2, statusBefore: 'ready', statusAfter: 'redeemed' }]);
    expect(res.json().undoUntil).toBe(new Date(t.clock.now().getTime() + 600_000).toISOString());
    const [card] = await customerCards();
    expect(card).toMatchObject({ status: 'redeemed', redeemedAt: t.clock.now() });
  });

  test('the oldest ready card is redeemed first', async () => {
    await stamp({ amount: 3 }); // 2 ready + 1/3
    t.clock.advance(121);
    await stamp({ amount: 1 }); // second card full
    const before = await customerCards();
    expect(before.map((c) => c.status)).toEqual(['ready', 'ready']);
    expect((await redeem()).json().progress).toEqual({ stamps: 0, target: 3, readyRewards: 1 });
    expect((await customerCards()).map((c) => c.status)).toEqual(['redeemed', 'ready']);
  });

  test('redeem right after the filling stamp is not blocked by the cooldown', async () => {
    await fill(2);
    const res = await redeem();
    expect(res.statusCode).toBe(200);
    expect(res.json().progress).toEqual({ stamps: 0, target: 3, readyRewards: 0 });
  });

  test('a redemption does not start a cooldown', async () => {
    await fill(2);
    t.clock.advance(121);
    expect((await redeem()).statusCode).toBe(200);
    expect((await stamp({ amount: 1 })).statusCode).toBe(200);
  });

  test('nothing to redeem', async () => {
    const res = await redeem();
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'no_reward_ready' });
    await fill(1);
    expect((await redeem()).json()).toEqual({ error: 'no_reward_ready' });
    expect((await events()).filter((e) => e.type === 'redeem')).toHaveLength(0);
  });

  test('redeem retry with the same key redeems once', async () => {
    await stamp({ amount: 3 });
    t.clock.advance(121);
    await stamp({ amount: 1 }); // two ready rewards
    const key = randomUUID();
    const a = await redeem({ idempotencyKey: key });
    t.clock.advance(3);
    const b = await redeem({ idempotencyKey: key });
    expect(b.statusCode).toBe(200);
    expect(b.json()).toEqual(a.json());
    expect(b.json().progress.readyRewards).toBe(1);
    expect(await progress()).toEqual({ stamps: 0, target: 3, readyRewards: 1 });
    expect((await events()).filter((e) => e.type === 'redeem')).toHaveLength(1);
  });

  test('two simultaneous redemptions with the same key redeem once', async () => {
    await stamp({ amount: 3 });
    t.clock.advance(121);
    await stamp({ amount: 1 });
    const key = randomUUID();
    const results = await Promise.all([redeem({ idempotencyKey: key }), redeem({ idempotencyKey: key }, staff2)]);
    expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(results[0].json().eventId).toBe(results[1].json().eventId);
    expect(await progress()).toEqual({ stamps: 0, target: 3, readyRewards: 1 });
  });

  test('an idempotency key is shared between stamps and redemptions', async () => {
    await fill(2);
    const key = randomUUID();
    t.clock.advance(121);
    expect((await stamp({ amount: 1, idempotencyKey: key })).statusCode).toBe(200);
    const res = await redeem({ idempotencyKey: key });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'validation' });

    const key2 = randomUUID();
    expect((await redeem({ idempotencyKey: key2 })).statusCode).toBe(200);
    t.clock.advance(121);
    const stamped = await stamp({ amount: 1, idempotencyKey: key2 });
    expect(stamped.statusCode).toBe(400);
    expect(stamped.json()).toEqual({ error: 'validation' });
    expect(await progress()).toEqual({ stamps: 1, target: 3, readyRewards: 0 });
  });

  test('the same redemption key for another customer is rejected', async () => {
    await fill(2);
    const other = await loginAs(t.app, '069555556', 'Maria');
    const key = randomUUID();
    await redeem({ idempotencyKey: key });
    const res = await redeem({ idempotencyKey: key, customerId: other.userId });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'validation' });
  });

  test('staff cannot redeem their own reward', async () => {
    await stampAs(t.app, staff2.token, businessId, { customerId: staff.userId, locationId, amount: 2 });
    const res = await redeem({ customerId: staff.userId });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({ error: 'self_stamp_forbidden' });
    expect((await events()).filter((e) => e.type === 'redeem')).toHaveLength(0);
  });

  test.each([{ customerId: 'nope' }, { locationId: 'nope' }, { idempotencyKey: 'nope' }])('redeem body %o is rejected', async (patch) => {
    const res = await redeem(patch);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'validation' });
  });

  test('redeem for an unknown customer is an unknown card; a foreign location is rejected', async () => {
    expect((await redeem({ customerId: randomUUID() })).json()).toEqual({ error: 'unknown_card' });
    await fill(2);
    const other = await createApprovedBusiness(t.app, '069000004');
    const res = await redeem({ locationId: other.locationId });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'validation' });
    expect(await progress()).toEqual({ stamps: 0, target: 3, readyRewards: 1 });
  });

  test.each(['pending', 'suspended'] as const)('business %s cannot redeem', async (status) => {
    await fill(2);
    await t.db.update(businesses).set({ status }).where(eq(businesses.id, businessId));
    const res = await redeem();
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({ error: 'business_not_approved' });
  });

  test('removed staff and outsiders cannot redeem', async () => {
    await fill(2);
    await call(t.app, 'DELETE', `/businesses/${businessId}/staff/${staff2.membershipId}`, { token: owner.token });
    expect((await redeem({}, staff2)).json()).toEqual({ error: 'forbidden' });
    const outsider = await loginAs(t.app, '069000009', 'Out');
    expect((await redeem({}, outsider)).json()).toEqual({ error: 'forbidden' });
  });
});

describe('undo', () => {
  test('undo a stamp, including carry-over cards', async () => {
    await fill(1);
    t.clock.advance(121);
    const s = await stamp({ amount: 4 }); // 1+4 = 5 → two ready, 1/3
    expect(s.json().progress).toEqual({ stamps: 1, target: 3, readyRewards: 2 });
    const res = await undo(s.json().eventId);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ progress: { stamps: 1, target: 3, readyRewards: 0 }, summary: { stamps: { progress: { stamps: 1, target: 3, readyRewards: 0 } } } });
    expect(await customerCards()).toHaveLength(1);
    expect(await progress()).toEqual({ stamps: 1, target: 3, readyRewards: 0 });
  });

  test('undo records an undo event and marks the original undone', async () => {
    const s = await stamp({ amount: 1 });
    t.clock.advance(30);
    await undo(s.json().eventId);
    const rows = await events();
    expect(rows).toHaveLength(2);
    const [original, u] = rows;
    expect(original.undone_at).toEqual(t.clock.now());
    expect(u).toMatchObject({
      type: 'undo',
      undoes_event_id: original.id,
      amount: 0,
      staff_id: staff.userId,
      location_id: locationId,
      customer_id: customer.id,
      business_id: businessId,
      created_at: t.clock.now(),
    });
    expect(u.deltas).toMatchObject([{ stampsBefore: 1, stampsAfter: 0, statusBefore: 'active', statusAfter: null }]);
    expect(u.idempotency_key).not.toBe(original.idempotency_key);
  });

  test('the undo event keeps the location of the original', async () => {
    const [second] = await t.db
      .insert(locations)
      .values({ businessId, address: 'Str. Doi 2' })
      .returning();
    const s = await stampAs(t.app, staff.token, businessId, { customerId: customer.id, locationId: second.id });
    await undo(s.json().eventId);
    expect((await events()).map((e) => e.location_id)).toEqual([second.id, second.id]);
  });

  test('after undo the customer can be stamped at once', async () => {
    const s = await stamp({ amount: 1 });
    t.clock.advance(10);
    expect((await undo(s.json().eventId)).statusCode).toBe(200);
    expect((await lookupAs(t.app, staff.token, businessId, { qr: customer.qr })).json().cooldownSecondsLeft).toBe(0);
    const again = await stamp({ amount: 1 });
    expect(again.statusCode).toBe(200);
    expect(again.json().progress).toEqual({ stamps: 1, target: 3, readyRewards: 0 });
  });

  test('undo a redemption gives the reward back', async () => {
    await fill(2);
    t.clock.advance(1);
    const r = await redeem();
    expect(r.json().progress.readyRewards).toBe(0);
    const res = await undo(r.json().eventId);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ progress: { stamps: 0, target: 3, readyRewards: 1 }, summary: { stamps: { progress: { stamps: 0, target: 3, readyRewards: 1 } } } });
    const [card] = await customerCards();
    expect(card).toMatchObject({ status: 'ready', redeemedAt: null });
  });

  test('undo at exactly 600 s is allowed', async () => {
    const s = await stamp({ amount: 1 });
    t.clock.advance(600);
    expect((await undo(s.json().eventId)).statusCode).toBe(200);
  });

  test('undo after 600 s is refused', async () => {
    const s = await stamp({ amount: 1 });
    t.clock.advance(601);
    const res = await undo(s.json().eventId);
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({ error: 'undo_not_allowed' });
    expect(await progress()).toEqual({ stamps: 1, target: 3, readyRewards: 0 });
  });

  test('only the staff member who did it can undo', async () => {
    const s = await stamp({ amount: 1 });
    for (const who of [staff2, owner]) {
      const res = await undo(s.json().eventId, who);
      expect(res.statusCode).toBe(403);
      expect(res.json()).toEqual({ error: 'undo_not_allowed' });
    }
    expect(await progress()).toEqual({ stamps: 1, target: 3, readyRewards: 0 });
    expect((await undo(s.json().eventId)).statusCode).toBe(200);
  });

  test('only the last action can be undone, and only once', async () => {
    const first = await stamp({ amount: 1 });
    const other = await loginAs(t.app, '069555556', 'Maria');
    t.clock.advance(5);
    const second = await stampAs(t.app, staff.token, businessId, { customerId: other.userId, locationId });
    const older = await undo(first.json().eventId);
    expect(older.statusCode).toBe(403);
    expect(older.json()).toEqual({ error: 'undo_not_allowed' });

    expect((await undo(second.json().eventId)).statusCode).toBe(200);
    const again = await undo(second.json().eventId);
    expect(again.statusCode).toBe(403);
    expect(again.json()).toEqual({ error: 'undo_not_allowed' });
    // Undoing the last action does not make the one before it undoable.
    expect((await undo(first.json().eventId)).json()).toEqual({ error: 'undo_not_allowed' });
    expect(await progress()).toEqual({ stamps: 1, target: 3, readyRewards: 0 });
  });

  test('undo is refused when the customer has a later event', async () => {
    const a = await stamp({ amount: 1 }, staff);
    t.clock.advance(121);
    await stamp({ amount: 1 }, staff2);
    const res = await undo(a.json().eventId, staff);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'undo_conflict' });
    expect(await progress()).toEqual({ stamps: 0, target: 3, readyRewards: 1 }); // 2 stamps of 3: ready
    expect((await events()).filter((e) => e.type === 'undo')).toHaveLength(0);
  });

  test('a later event that was undone does not block the undo', async () => {
    const a = await stamp({ amount: 1 }, staff);
    t.clock.advance(121);
    const b = await stamp({ amount: 2 }, staff2);
    expect((await undo(b.json().eventId, staff2)).statusCode).toBe(200);
    const res = await undo(a.json().eventId, staff);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ progress: { stamps: 0, target: 3, readyRewards: 0 }, summary: { stamps: { progress: { stamps: 0, target: 3, readyRewards: 0 } } } });
  });

  test('two simultaneous undo calls produce one undo', async () => {
    const s = await stamp({ amount: 2 });
    const results = await Promise.all([undo(s.json().eventId), undo(s.json().eventId)]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 403]);
    expect(results.find((r) => r.statusCode === 403)!.json()).toEqual({ error: 'undo_not_allowed' });
    expect((await events()).filter((e) => e.type === 'undo')).toHaveLength(1);
    expect(await progress()).toEqual({ stamps: 0, target: 3, readyRewards: 0 });
  });

  test('cards that no longer match the event are an undo_conflict and nothing changes', async () => {
    const s = await stamp({ amount: 1 });
    await t.db.update(cards).set({ stamps: 0 }).where(eq(cards.userId, customer.id));
    const res = await undo(s.json().eventId);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ error: 'undo_conflict' });
    expect((await events()).map((e) => [e.type, e.undone_at])).toEqual([['stamp', null]]);
    expect(await progress()).toEqual({ stamps: 0, target: 3, readyRewards: 0 });
  });

  test.each([
    ['an unknown event', () => randomUUID()],
    ['a malformed event id', () => 'nope'],
  ])('%s is undo_not_allowed', async (_name, id) => {
    const res = await undo(id());
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({ error: 'undo_not_allowed' });
  });

  test('an event of another business is undo_not_allowed', async () => {
    const other = await createApprovedBusiness(t.app, '069000004');
    await setProgram(t.app, other.ownerToken, other.businessId);
    await call(t.app, 'POST', `/businesses/${other.businessId}/staff`, { token: other.ownerToken, payload: { phone: '069000002' } });
    await loginAs(t.app, '069000002', 'Vlad'); // accepts the second invite
    const s = await stampAs(t.app, staff.token, other.businessId, { customerId: customer.id, locationId: other.locationId });
    expect(s.statusCode).toBe(200);
    const res = await undo(s.json().eventId);
    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({ error: 'undo_not_allowed' });
  });

  test('an undo event cannot itself be undone', async () => {
    const s = await stamp({ amount: 1 });
    await undo(s.json().eventId);
    const undoEvent = (await events()).find((e) => e.type === 'undo')!;
    expect((await undo(undoEvent.id)).json()).toEqual({ error: 'undo_not_allowed' });
  });

  test('undo needs an approved business and a current membership', async () => {
    const s = await stamp({ amount: 1 });
    await t.db.update(businesses).set({ status: 'suspended' }).where(eq(businesses.id, businessId));
    expect((await undo(s.json().eventId)).json()).toEqual({ error: 'business_not_approved' });
    await t.db.update(businesses).set({ status: 'approved' }).where(eq(businesses.id, businessId));
    await call(t.app, 'DELETE', `/businesses/${businessId}/staff/${staff.membershipId}`, { token: owner.token });
    expect((await undo(s.json().eventId)).json()).toEqual({ error: 'forbidden' });
    expect(await progress()).toEqual({ stamps: 1, target: 3, readyRewards: 0 });
  });
});
