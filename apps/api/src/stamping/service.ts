import { randomUUID } from 'node:crypto';
import {
  LIMITS,
  parseQr,
  type ActionResult,
  type Lookup,
  type LookupBody,
  type Progress,
  type StampBody,
} from '@bonusgo/shared';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import type { AppDeps } from '../app';
import { normalizePhone } from '../auth/phone';
import { getProgram } from '../businesses/service';
import type { Db } from '../db/client';
import { businesses, cards, locations, stampEvents, users } from '../db/schema';
import { AppError } from '../http/errors';
import { applyDeltas, applyStamp, summarize, type CardDelta, type CardState } from './engine';

type Deps = Pick<AppDeps, 'db' | 'clock' | 'config'>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Executor = Db | Tx;
type EventRow = typeof stampEvents.$inferSelect;

const COOLDOWN_MS = LIMITS.cooldownSeconds * 1000;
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

/** Whole seconds, rounded up, until the customer may be stamped again; 0 when not cooling down. */
async function cooldownSecondsLeft(db: Executor, businessId: string, customerId: string, now: Date): Promise<number> {
  const [last] = await db
    .select({ createdAt: stampEvents.createdAt })
    .from(stampEvents)
    .where(
      and(
        eq(stampEvents.businessId, businessId),
        eq(stampEvents.customerId, customerId),
        eq(stampEvents.type, 'stamp'),
        isNull(stampEvents.undoneAt),
      ),
    )
    .orderBy(desc(stampEvents.createdAt))
    .limit(1);
  if (!last) return 0;
  const leftMs = last.createdAt.getTime() + COOLDOWN_MS - now.getTime();
  return leftMs > 0 ? Math.ceil(leftMs / 1000) : 0;
}

/** Applies engine deltas to the cards table. Each update is guarded by the state the delta expects. */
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
    if (d.statusBefore === null || d.statusAfter === null) throw new Error(`unsupported delta for card ${d.cardId}`);
    const updated = await tx
      .update(cards)
      .set({ stamps: d.stampsAfter, status: d.statusAfter })
      .where(and(eq(cards.id, d.cardId), eq(cards.stamps, d.stampsBefore), eq(cards.status, d.statusBefore)))
      .returning({ id: cards.id });
    if (updated.length !== 1) throw new Error(`card ${d.cardId} no longer matches the delta`);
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
  const [row] = await db.select({ id: users.id, firstName: users.firstName, status: users.status }).from(users).where(where);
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
  } else {
    const phone = normalizePhone(body.phone, config.defaultCountry);
    if (!phone) throw new AppError(404, 'unknown_card');
    where = eq(users.phone, phone);
  }
  const customer = await findActiveCustomer(db, where);
  if (customer.id === staffId) throw new AppError(403, 'self_stamp_forbidden');
  const progress = await currentProgress(db, businessId, customer.id);
  return {
    customer: { id: customer.id, firstName: customer.firstName },
    progress,
    cooldownSecondsLeft: await cooldownSecondsLeft(db, businessId, customer.id, clock.now()),
  };
}

/**
 * The result of an action already recorded under this idempotency key. A key reused for another
 * customer or another kind of action is a client error.
 */
async function replay(db: Executor, event: EventRow, businessId: string, customerId: string): Promise<ActionResult> {
  if (event.type !== 'stamp' || event.customerId !== customerId) throw new AppError(400, 'validation');
  return {
    eventId: event.id,
    progress: await currentProgress(db, businessId, customerId),
    undoUntil: new Date(event.createdAt.getTime() + UNDO_WINDOW_MS).toISOString(),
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

export async function stampCustomer(deps: Deps, staffId: string, businessId: string, body: StampBody): Promise<ActionResult> {
  const { db, clock } = deps;
  try {
    return await db.transaction(async (tx) => {
      await lockCustomer(tx, businessId, body.customerId);

      const previous = await findByKey(tx, businessId, body.idempotencyKey);
      if (previous) return replay(tx, previous, businessId, body.customerId);

      await findActiveCustomer(tx, eq(users.id, body.customerId));
      if (body.customerId === staffId) throw new AppError(403, 'self_stamp_forbidden');
      const [location] = await tx
        .select({ id: locations.id })
        .from(locations)
        .where(and(eq(locations.id, body.locationId), eq(locations.businessId, businessId)));
      if (!location) throw new AppError(400, 'validation');
      const program = await getProgram(tx, businessId);
      if (!program) throw new AppError(404, 'no_program');

      const now = clock.now();
      const retryAfterSeconds = await cooldownSecondsLeft(tx, businessId, body.customerId, now);
      if (retryAfterSeconds > 0) throw new AppError(429, 'cooldown', { retryAfterSeconds });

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
        undoUntil: new Date(now.getTime() + UNDO_WINDOW_MS).toISOString(),
      };
    });
  } catch (err) {
    // A concurrent request with the same key but another customer held a different lock and
    // committed first: answer as a replay would.
    if (!isKeyConflict(err)) throw err;
    const previous = await findByKey(db, businessId, body.idempotencyKey);
    if (!previous) throw err;
    return replay(db, previous, businessId, body.customerId);
  }
}
