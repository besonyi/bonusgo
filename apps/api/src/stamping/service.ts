import { randomUUID } from 'node:crypto';
import {
  LIMITS,
  parseMemberCode,
  parseQr,
  type ActionResult,
  type CooldownKind,
  type CustomerSummary,
  type Lookup,
  type LookupBody,
  type Programs,
  type Progress,
  type Receipt,
  type RedeemBody,
  type StampBody,
  type UndoResult,
  type VisitBody,
  type VisitResult,
} from '@bonusgo/shared';
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import type { AppDeps } from '../app';
import { normalizePhone } from '../auth/phone';
import { getProgram } from '../businesses/service';
import type { Db } from '../db/client';
import { businesses, cards, locations, stampEvents, users } from '../db/schema';
import { AppError } from '../http/errors';
import { getPrograms } from '../programs/service';
import {
  applyWalletDelta,
  computePurchase,
  invertWalletDelta,
  NotEnoughPoints,
  summarizeDiscount,
  summarizePoints,
  type WalletDelta,
} from '../rewards/engine';
import { EMPTY_WALLET, loadWallet, persistWalletDelta } from '../rewards/wallets';
import {
  applyDeltas,
  applyRedeem,
  applyStamp,
  EngineError,
  invertDeltas,
  NoRewardReady,
  summarize,
  type CardDelta,
  type CardState,
} from './engine';

type Deps = Pick<AppDeps, 'db' | 'clock' | 'config'>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type Executor = Db | Tx;
type EventRow = typeof stampEvents.$inferSelect;
type ActionType = 'stamp' | 'redeem' | 'visit';
const ACTION_TYPES: ActionType[] = ['stamp', 'redeem', 'visit'];
/**
 * What each cooldown counts (I1): stamps wait while a non-undone event that gave stamps is inside
 * the window; a bill waits while a non-undone event with a bill is. A stamp-only visit therefore
 * never holds back the bill of the same purchase, and neither can be recorded twice by a double scan.
 */
const COOLDOWN_EVENTS: Record<CooldownKind, SQL | undefined> = {
  stamps: and(inArray(stampEvents.type, ['stamp', 'visit']), gt(stampEvents.amount, 0)),
  bill: and(eq(stampEvents.type, 'visit'), isNotNull(stampEvents.billMinor)),
};
type Cooldowns = Record<CooldownKind, number>;

const UNDO_WINDOW_MS = LIMITS.undoWindowSeconds * 1000;

/** Read on every request, so a suspension takes effect at once. */
export async function requireApprovedBusiness(db: Executor, businessId: string): Promise<void> {
  const [row] = await db.select({ status: businesses.status }).from(businesses).where(eq(businesses.id, businessId));
  if (row?.status !== 'approved') throw new AppError(403, 'business_not_approved');
}

/** Serialises every change to one customer's cards at one business, until the transaction ends. */
export async function lockCustomer(tx: Tx, businessId: string, customerId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`card:${businessId}:${customerId}`}, 0))`);
}

/** All of the customer's cards at the business, in a deterministic order. */
export async function loadCards(db: Executor, businessId: string, customerId: string): Promise<CardState[]> {
  return db
    .select({ id: cards.id, stamps: cards.stamps, target: cards.target, status: cards.status, createdAt: cards.createdAt })
    .from(cards)
    .where(and(eq(cards.businessId, businessId), eq(cards.userId, customerId)))
    .orderBy(asc(cards.createdAt), asc(cards.id));
}

/** Whole seconds, rounded up, until the customer may be given stamps again, and billed again; 0 when not cooling. */
async function cooldownsLeft(db: Executor, businessId: string, customerId: string, now: Date, cooldownSeconds: number): Promise<Cooldowns> {
  const left = async (kind: CooldownKind) => {
    const [last] = await db
      .select({ createdAt: stampEvents.createdAt })
      .from(stampEvents)
      .where(
        and(
          eq(stampEvents.businessId, businessId),
          eq(stampEvents.customerId, customerId),
          COOLDOWN_EVENTS[kind],
          isNull(stampEvents.undoneAt),
        ),
      )
      .orderBy(desc(stampEvents.createdAt))
      .limit(1);
    if (!last) return 0;
    const leftMs = last.createdAt.getTime() + cooldownSeconds * 1000 - now.getTime();
    return leftMs > 0 ? Math.ceil(leftMs / 1000) : 0;
  };
  // One after the other: inside a transaction both run on the one connection anyway.
  return { stamps: await left('stamps'), bill: await left('bill') };
}

/** Lookup and visit answers carry both cooldowns; `cooldownSecondsLeft` is the stamps' (backward compatible). */
const cooldownBody = (c: Cooldowns) => ({ cooldownSecondsLeft: c.stamps, billCooldownSecondsLeft: c.bill });

/**
 * Refuses what is cooling, with the kind refused. A visit with both a bill and stamps is refused
 * when either cools, the bill named first: nothing is silently dropped, and the till then offers
 * the bill with 0 stamps.
 */
function refuseCooling(c: Cooldowns, wants: { stamps: boolean; bill: boolean }): void {
  const kind: CooldownKind | null = wants.bill && c.bill > 0 ? 'bill' : wants.stamps && c.stamps > 0 ? 'stamps' : null;
  if (kind) throw new AppError(429, 'cooldown', { retryAfterSeconds: c[kind], kind });
}

/**
 * Applies engine deltas to the cards table. Each update or delete is guarded by the state the
 * delta expects; a card that no longer matches throws an EngineError. A card that becomes
 * redeemed gets `redeemed_at`; one that stops being redeemed (an undo) has it cleared.
 */
async function persistDeltas(tx: Tx, deltas: CardDelta[], owner: { businessId: string; customerId: string }, now: Date) {
  for (const d of deltas) {
    if (d.created) {
      if (d.statusAfter === null) throw new Error(`delta creates card ${d.cardId} without a status`);
      await tx.insert(cards).values({
        id: d.cardId,
        userId: owner.customerId,
        businessId: owner.businessId,
        stamps: d.stampsAfter,
        target: d.target,
        status: d.statusAfter,
        createdAt: now,
      });
      continue;
    }
    if (d.statusBefore === null) throw new Error(`delta for card ${d.cardId} neither creates nor changes a card`);
    const expected = and(eq(cards.id, d.cardId), eq(cards.stamps, d.stampsBefore), eq(cards.status, d.statusBefore));
    let touched: { id: string }[];
    if (d.statusAfter === null) {
      touched = await tx.delete(cards).where(expected).returning({ id: cards.id });
    } else {
      const redeemedAt =
        d.statusAfter === 'redeemed' ? { redeemedAt: now } : d.statusBefore === 'redeemed' ? { redeemedAt: null } : {};
      touched = await tx
        .update(cards)
        .set({ stamps: d.stampsAfter, status: d.statusAfter, ...redeemedAt })
        .where(expected)
        .returning({ id: cards.id });
    }
    if (touched.length !== 1) throw new EngineError(`card ${d.cardId} no longer matches the delta`);
  }
}

async function requireProgramTarget(db: Executor, businessId: string): Promise<number> {
  const program = await getProgram(db, businessId);
  if (!program) throw new AppError(404, 'no_program');
  return program.stampsRequired;
}

async function currentProgress(db: Executor, businessId: string, customerId: string): Promise<Progress> {
  const target = await requireProgramTarget(db, businessId);
  return summarize(await loadCards(db, businessId, customerId), target);
}

async function findActiveCustomer(db: Executor, where: ReturnType<typeof eq>) {
  const [row] = await db.select({ id: users.id, firstName: users.firstName, phone: users.phone, status: users.status }).from(users).where(where);
  if (!row || row.status !== 'active') throw new AppError(404, 'unknown_card');
  return row;
}

export async function lookupCustomer(deps: Deps, staffId: string, businessId: string, body: LookupBody): Promise<Lookup> {
  const { db, clock, config } = deps;
  let where: ReturnType<typeof eq>;
  if ('qr' in body) {
    const token = parseQr(body.qr);
    if (!token) throw new AppError(404, 'unknown_card');
    where = eq(users.qrToken, token);
  } else if ('code' in body) {
    const code = parseMemberCode(body.code);
    if (!code) throw new AppError(404, 'unknown_card');
    where = eq(users.memberCode, code);
  } else {
    const phone = normalizePhone(body.phone, config.defaultCountry);
    if (!phone) throw new AppError(404, 'unknown_card');
    where = eq(users.phone, phone);
  }
  const customer = await findActiveCustomer(db, where);
  if (customer.id === staffId) throw new AppError(403, 'self_stamp_forbidden');
  const programs = await getPrograms(db, businessId);
  if (!programs.stamps && !programs.discount && !programs.points) throw new AppError(404, 'no_program');
  const now = clock.now();
  const summary = await summaryFor(db, programs, businessId, customer.id, now);
  return {
    customer: { id: customer.id, firstName: customer.firstName, phoneTail: customer.phone.slice(-3) },
    progress: summary.stamps?.progress ?? null,
    summary,
    ...cooldownBody(await cooldownsLeft(db, businessId, customer.id, now, config.stampCooldownSeconds)),
  };
}

async function summaryFor(
  db: Executor,
  programs: Programs,
  businessId: string,
  customerId: string,
  now: Date,
): Promise<CustomerSummary> {
  const wallet = (await loadWallet(db, businessId, customerId)) ?? EMPTY_WALLET;
  const { stamps } = programs;
  return {
    stamps: stamps
      ? {
          enabled: stamps.enabled,
          progress: summarize(await loadCards(db, businessId, customerId), stamps.stampsRequired),
          stampName: stamps.stampName,
          rewardTextRo: stamps.rewardTextRo,
          rewardTextRu: stamps.rewardTextRu,
          rewardTextEn: stamps.rewardTextEn,
        }
      : null,
    discount: summarizeDiscount(wallet, programs.discount, now),
    points: summarizePoints(wallet, programs.points),
  };
}

/** What one customer holds at one business, per programme; a part is null when the business has no such programme. */
export async function buildSummary(db: Executor, businessId: string, customerId: string, now: Date): Promise<CustomerSummary> {
  return summaryFor(db, await getPrograms(db, businessId), businessId, customerId, now);
}

const undoUntil = (createdAt: Date) => new Date(createdAt.getTime() + UNDO_WINDOW_MS).toISOString();

/** The answer to a replayed stamp or redemption: the recorded event with the current progress. */
async function actionReplay(db: Executor, event: EventRow): Promise<ActionResult> {
  return {
    eventId: event.id,
    progress: await currentProgress(db, event.businessId, event.customerId),
    undoUntil: undoUntil(event.createdAt),
  };
}

async function findByKey(db: Executor, businessId: string, key: string): Promise<EventRow | undefined> {
  const [row] = await db
    .select()
    .from(stampEvents)
    .where(and(eq(stampEvents.businessId, businessId), eq(stampEvents.idempotencyKey, key)));
  return row;
}

function isKeyConflict(err: unknown): boolean {
  for (let e: unknown = err; e; e = (e as { cause?: unknown }).cause) {
    const pg = e as { code?: string; constraint_name?: string };
    if (pg.code === '23505' && pg.constraint_name === 'stamp_events_business_key') return true;
  }
  return false;
}

/**
 * Runs one stamp, redemption or visit under the customer's lock. A key already used at this
 * business is answered from the recorded event by `replay` instead of running `work` again; keys
 * are shared between all three, and a key reused for another customer or another kind of action
 * is a client error.
 */
async function idempotentAction<R>(
  db: Db,
  type: ActionType,
  businessId: string,
  body: { customerId: string; idempotencyKey: string },
  work: (tx: Tx) => Promise<R>,
  replay: (db: Executor, event: EventRow) => Promise<R>,
): Promise<R> {
  const answer = (ex: Executor, event: EventRow) => {
    if (event.type !== type || event.customerId !== body.customerId) throw new AppError(400, 'validation');
    return replay(ex, event);
  };
  try {
    return await db.transaction(async (tx) => {
      await lockCustomer(tx, businessId, body.customerId);
      const previous = await findByKey(tx, businessId, body.idempotencyKey);
      if (previous) return answer(tx, previous);
      return work(tx);
    });
  } catch (err) {
    // A concurrent request with the same key but another customer held a different lock and
    // committed first: answer as a replay would.
    if (!isKeyConflict(err)) throw err;
    const previous = await findByKey(db, businessId, body.idempotencyKey);
    if (!previous) throw err;
    return answer(db, previous);
  }
}

/** The customer is active and not the caller, and the location belongs to the business. */
async function requireActionTarget(
  tx: Tx,
  staffId: string,
  businessId: string,
  body: { customerId: string; locationId: string },
): Promise<void> {
  await findActiveCustomer(tx, eq(users.id, body.customerId));
  if (body.customerId === staffId) throw new AppError(403, 'self_stamp_forbidden');
  const [location] = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(and(eq(locations.id, body.locationId), eq(locations.businessId, businessId)));
  if (!location) throw new AppError(400, 'validation');
}

export async function stampCustomer(deps: Deps, staffId: string, businessId: string, body: StampBody): Promise<ActionResult> {
  const { db, clock, config } = deps;
  return idempotentAction(db, 'stamp', businessId, body, async (tx): Promise<ActionResult> => {
    await requireActionTarget(tx, staffId, businessId, body);
    const program = (await getPrograms(tx, businessId)).stamps;
    if (!program) throw new AppError(404, 'no_program');
    // Ruling 6: a switched-off programme keeps what was earned (redeem and undo still work) but gives no new stamps.
    if (!program.enabled) throw new AppError(409, 'program_off');

    const now = clock.now();
    refuseCooling(await cooldownsLeft(tx, businessId, body.customerId, now, config.stampCooldownSeconds), { stamps: true, bill: false });

    const before = await loadCards(tx, businessId, body.customerId);
    const bonus = before.length === 0 ? program.welcomeBonus : 0;
    const deltas = applyStamp(before, {
      amount: body.amount,
      bonus,
      currentTarget: program.stampsRequired,
      newId: randomUUID,
    });
    await persistDeltas(tx, deltas, { businessId, customerId: body.customerId }, now);
    const [event] = await tx
      .insert(stampEvents)
      .values({
        businessId,
        locationId: body.locationId,
        customerId: body.customerId,
        staffId,
        type: 'stamp',
        amount: body.amount,
        bonus,
        deltas,
        idempotencyKey: body.idempotencyKey,
        createdAt: now,
      })
      .returning({ id: stampEvents.id });

    return {
      eventId: event.id,
      progress: summarize(applyDeltas(before, deltas, now), program.stampsRequired),
      undoUntil: undoUntil(now),
    };
  }, actionReplay);
}

/** Redeems the customer's oldest ready card. No cooldown applies. */
export async function redeemReward(deps: Deps, staffId: string, businessId: string, body: RedeemBody): Promise<ActionResult> {
  const { db, clock } = deps;
  return idempotentAction(db, 'redeem', businessId, body, async (tx): Promise<ActionResult> => {
    await requireActionTarget(tx, staffId, businessId, body);

    const now = clock.now();
    const before = await loadCards(tx, businessId, body.customerId);
    let deltas: CardDelta[];
    try {
      deltas = applyRedeem(before);
    } catch (err) {
      if (err instanceof NoRewardReady) throw new AppError(409, 'no_reward_ready');
      throw err;
    }
    const target = await requireProgramTarget(tx, businessId);
    await persistDeltas(tx, deltas, { businessId, customerId: body.customerId }, now);
    const [event] = await tx
      .insert(stampEvents)
      .values({
        businessId,
        locationId: body.locationId,
        customerId: body.customerId,
        staffId,
        type: 'redeem',
        amount: 1,
        deltas,
        idempotencyKey: body.idempotencyKey,
        createdAt: now,
      })
      .returning({ id: stampEvents.id });

    return {
      eventId: event.id,
      progress: summarize(applyDeltas(before, deltas, now), target),
      undoUntil: undoUntil(now),
    };
  }, actionReplay);
}

const rewardEarned = (deltas: CardDelta[]) => deltas.some((d) => d.statusAfter === 'ready' && d.statusBefore !== 'ready');

/** The receipt recorded on a visit event, or null for a visit without a bill. */
function recordedReceipt(event: EventRow): Receipt | null {
  if (event.billMinor === null) return null;
  return {
    billMinor: event.billMinor,
    discountPercent: event.discountPercent,
    discountMinor: event.discountMinor,
    pointsUsed: event.pointsUsed,
    payMinor: event.billMinor - event.discountMinor - event.pointsUsed * LIMITS.minorPerPoint,
    pointsEarned: event.pointsEarned,
  };
}

/**
 * Records stamps and a purchase as one visit, in one transaction under the customer's lock (which
 * covers the wallet too, so two visits cannot spend the same points). A replayed key answers with
 * the recorded receipt and the customer's current summary.
 */
export async function recordVisit(deps: Deps, staffId: string, businessId: string, body: VisitBody): Promise<VisitResult> {
  const { db, clock, config } = deps;
  const replay = async (ex: Executor, event: EventRow): Promise<VisitResult> => ({
    eventId: event.id,
    undoUntil: undoUntil(event.createdAt),
    summary: await buildSummary(ex, businessId, event.customerId, clock.now()),
    receipt: recordedReceipt(event),
    rewardEarned: rewardEarned(event.deltas as CardDelta[]),
    ...cooldownBody(await cooldownsLeft(ex, businessId, event.customerId, clock.now(), config.stampCooldownSeconds)),
  });

  return idempotentAction(db, 'visit', businessId, body, async (tx): Promise<VisitResult> => {
    await requireActionTarget(tx, staffId, businessId, body);
    const programs = await getPrograms(tx, businessId);
    if (body.stamps > 0 && !programs.stamps?.enabled) throw new AppError(409, 'program_off');
    if (body.billMinor !== undefined) {
      if (!programs.discount && !programs.points) throw new AppError(409, 'program_off');
      if (body.billMinor > programs.maxBillMinor) {
        throw new AppError(400, 'bill_too_high', { maxBillMinor: programs.maxBillMinor });
      }
    }

    const now = clock.now();
    refuseCooling(await cooldownsLeft(tx, businessId, body.customerId, now, config.stampCooldownSeconds), {
      stamps: body.stamps > 0,
      bill: body.billMinor !== undefined,
    });
    const owner = { businessId, customerId: body.customerId };

    let receipt: Receipt | null = null;
    let walletDelta: WalletDelta | null = null;
    if (body.billMinor !== undefined) {
      const wallet = await loadWallet(tx, businessId, body.customerId);
      try {
        ({ receipt, delta: walletDelta } = computePurchase({
          wallet: wallet ?? EMPTY_WALLET,
          walletExists: wallet !== null,
          discount: programs.discount,
          points: programs.points,
          billMinor: body.billMinor,
          pointsToUse: body.pointsToUse ?? 0,
          now,
        }));
      } catch (err) {
        if (err instanceof NotEnoughPoints) throw new AppError(409, 'not_enough_points');
        throw err;
      }
      await persistWalletDelta(tx, walletDelta, owner);
    }

    let deltas: CardDelta[] = [];
    let bonus = 0;
    if (body.stamps > 0 && programs.stamps) {
      const before = await loadCards(tx, businessId, body.customerId);
      bonus = before.length === 0 ? programs.stamps.welcomeBonus : 0;
      deltas = applyStamp(before, {
        amount: body.stamps,
        bonus,
        currentTarget: programs.stamps.stampsRequired,
        newId: randomUUID,
      });
      await persistDeltas(tx, deltas, owner, now);
    }

    const [event] = await tx
      .insert(stampEvents)
      .values({
        businessId,
        locationId: body.locationId,
        customerId: body.customerId,
        staffId,
        type: 'visit',
        amount: body.stamps,
        bonus,
        deltas,
        billMinor: receipt?.billMinor ?? null,
        discountPercent: receipt?.discountPercent ?? 0,
        discountMinor: receipt?.discountMinor ?? 0,
        pointsUsed: receipt?.pointsUsed ?? 0,
        pointsEarned: receipt?.pointsEarned ?? 0,
        walletDelta,
        idempotencyKey: body.idempotencyKey,
        createdAt: now,
      })
      .returning({ id: stampEvents.id });

    return {
      eventId: event.id,
      undoUntil: undoUntil(now),
      summary: await summaryFor(tx, programs, businessId, body.customerId, now),
      receipt,
      rewardEarned: rewardEarned(deltas),
      ...cooldownBody(await cooldownsLeft(tx, businessId, body.customerId, now, config.stampCooldownSeconds)),
    };
  }, replay);
}

/** A stamp, redemption or visit of this business, or undefined. */
async function findAction(db: Executor, businessId: string, eventId: string): Promise<EventRow | undefined> {
  const [row] = await db
    .select()
    .from(stampEvents)
    .where(and(eq(stampEvents.id, eventId), eq(stampEvents.businessId, businessId), inArray(stampEvents.type, ACTION_TYPES)));
  return row;
}

/**
 * Undoes the caller's own most recent stamp, redemption or visit at the business, within the undo
 * window. "Most recent" counts undone actions too, so only one action can ever be undone in a
 * row. Two events with the same time are treated as possibly later than each other, so an
 * ambiguous order refuses the undo rather than guessing.
 */
export async function undoEvent(deps: Deps, staffId: string, businessId: string, eventId: string): Promise<UndoResult> {
  const { db, clock } = deps;
  const notAllowed = () => new AppError(403, 'undo_not_allowed');
  const found = await findAction(db, businessId, eventId);
  if (!found) throw notAllowed();

  return db.transaction(async (tx) => {
    await lockCustomer(tx, businessId, found.customerId);
    const event = await findAction(tx, businessId, eventId);
    const now = clock.now();
    if (
      !event ||
      event.staffId !== staffId ||
      event.undoneAt !== null ||
      now.getTime() - event.createdAt.getTime() > UNDO_WINDOW_MS
    ) {
      throw notAllowed();
    }
    const atOrAfter = or(
      gt(stampEvents.createdAt, event.createdAt),
      and(eq(stampEvents.createdAt, event.createdAt), ne(stampEvents.id, event.id)),
    );
    const [newerOwn] = await tx
      .select({ id: stampEvents.id })
      .from(stampEvents)
      .where(
        and(
          eq(stampEvents.businessId, businessId),
          eq(stampEvents.staffId, staffId),
          inArray(stampEvents.type, ACTION_TYPES),
          atOrAfter,
        ),
      )
      .limit(1);
    if (newerOwn) throw notAllowed();

    const [later] = await tx
      .select({ id: stampEvents.id })
      .from(stampEvents)
      .where(
        and(
          eq(stampEvents.businessId, businessId),
          eq(stampEvents.customerId, event.customerId),
          inArray(stampEvents.type, ACTION_TYPES),
          isNull(stampEvents.undoneAt),
          atOrAfter,
        ),
      )
      .limit(1);
    if (later) throw new AppError(409, 'undo_conflict');

    const owner = { businessId, customerId: event.customerId };
    const before = await loadCards(tx, businessId, event.customerId);
    const inverted = invertDeltas(event.deltas as CardDelta[]);
    const walletDelta = event.walletDelta as WalletDelta | null;
    const invertedWallet = walletDelta ? invertWalletDelta(walletDelta) : null;
    try {
      applyDeltas(before, inverted, now); // refuses an inverse the cards no longer allow
      await persistDeltas(tx, inverted, owner, now);
      if (invertedWallet) {
        applyWalletDelta(await loadWallet(tx, businessId, event.customerId), invertedWallet);
        await persistWalletDelta(tx, invertedWallet, owner);
      }
    } catch (err) {
      // Throwing rolls the transaction back, so nothing changes.
      if (err instanceof EngineError) throw new AppError(409, 'undo_conflict');
      throw err;
    }
    await tx.update(stampEvents).set({ undoneAt: now }).where(eq(stampEvents.id, event.id));
    await tx.insert(stampEvents).values({
      businessId,
      locationId: event.locationId,
      customerId: event.customerId,
      staffId,
      type: 'undo',
      amount: 0,
      deltas: inverted,
      walletDelta: invertedWallet,
      idempotencyKey: randomUUID(),
      undoesEventId: event.id,
      createdAt: now,
    });
    // Read back inside the transaction: the customer as they now stand, per programme.
    const summary = await buildSummary(tx, businessId, event.customerId, now);
    return { progress: summary.stamps?.progress ?? null, summary };
  });
}
