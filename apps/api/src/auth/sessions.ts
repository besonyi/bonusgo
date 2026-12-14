import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { Clock } from '../clock';
import type { Db } from '../db/client';
import { sessions, users } from '../db/schema';

const DAY_MS = 24 * 60 * 60 * 1000;
/** A session is only rewritten when it was last used more than this long ago. */
const TOUCH_AFTER_MS = 60 * 60 * 1000;

export const randomToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

type Executor = Pick<Db, 'insert'>;
type User = typeof users.$inferSelect;

export async function createSession(
  db: Executor,
  deps: { clock: Clock; sessionDays: number },
  input: { userId: string; deviceId: string },
): Promise<string> {
  const token = randomToken();
  const now = deps.clock.now();
  await db.insert(sessions).values({
    userId: input.userId,
    tokenHash: hashToken(token),
    deviceId: input.deviceId,
    expiresAt: new Date(now.getTime() + deps.sessionDays * DAY_MS),
    lastUsedAt: now,
    createdAt: now,
  });
  return token;
}

export interface FoundSession {
  sessionId: string;
  user: User;
  /** True when this call pushed the expiry forward. */
  extended: boolean;
}

/** Finds a live session for the token and extends it. Null when unknown, revoked or expired. */
export async function findSession(
  deps: { db: Db; clock: Clock; sessionDays: number },
  token: string,
): Promise<FoundSession | null> {
  const now = deps.clock.now();
  const [row] = await deps.db
    .select({ session: sessions, user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hashToken(token)), isNull(sessions.revokedAt), gt(sessions.expiresAt, now)));
  if (!row) return null;

  let extended = false;
  if (now.getTime() - row.session.lastUsedAt.getTime() >= TOUCH_AFTER_MS) {
    await deps.db
      .update(sessions)
      .set({ lastUsedAt: now, expiresAt: new Date(now.getTime() + deps.sessionDays * DAY_MS) })
      .where(eq(sessions.id, row.session.id));
    extended = true;
  }
  return { sessionId: row.session.id, user: row.user, extended };
}

export async function revokeSession(deps: { db: Db; clock: Clock }, sessionId: string): Promise<void> {
  await deps.db.update(sessions).set({ revokedAt: deps.clock.now() }).where(eq(sessions.id, sessionId));
}
