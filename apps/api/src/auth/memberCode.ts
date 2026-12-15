import { randomInt } from 'node:crypto';
import { isEasyMemberCode } from '@bonusgo/shared';
import { and, eq, isNull } from 'drizzle-orm';
import type { Executor } from '../stamping/service';
import { users } from '../db/schema';

export const MEMBER_CODE_TRIES = 10;

export class MemberCodeExhausted extends Error {
  constructor() {
    super(`no free member code after ${MEMBER_CODE_TRIES} tries`);
  }
}

export const randomMemberCode = (): string => String(randomInt(0, 1_000_000)).padStart(6, '0');

/** True for a Postgres unique violation, however the driver wraps it. */
export function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === '23505' || e?.cause?.code === '23505';
}

/**
 * A random six-digit code that is not easy to guess and not held by any user (ruling 8):
 * up to 10 tries, then it throws (a 500). The check is a read, so a concurrent insert can
 * still collide; callers write with the unique index as the last word and retry on it.
 */
export async function newMemberCode(db: Executor, random: () => string = randomMemberCode): Promise<string> {
  for (let i = 0; i < MEMBER_CODE_TRIES; i++) {
    const code = random();
    if (isEasyMemberCode(code)) continue;
    const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.memberCode, code)).limit(1);
    if (!taken) return code;
  }
  throw new MemberCodeExhausted();
}

/** Runs a write that sets a fresh code; a collision with a concurrent writer draws again. */
export async function withFreshCode<T>(db: Executor, write: (code: string) => Promise<T>, random?: () => string): Promise<T> {
  for (let i = 0; i < MEMBER_CODE_TRIES; i++) {
    const code = await newMemberCode(db, random);
    try {
      return await write(code);
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
  }
  throw new MemberCodeExhausted();
}

/** The user's code, assigning one first to a user created before codes existed. */
export async function ensureMemberCode(
  db: Executor,
  user: { id: string; memberCode: string | null },
  random?: () => string,
): Promise<string> {
  if (user.memberCode) return user.memberCode;
  return withFreshCode(
    db,
    async (code) => {
      const [row] = await db
        .update(users)
        .set({ memberCode: code })
        .where(and(eq(users.id, user.id), isNull(users.memberCode)))
        .returning({ memberCode: users.memberCode });
      if (row) return row.memberCode as string;
      // Another request assigned one first; keep theirs.
      const [current] = await db.select({ memberCode: users.memberCode }).from(users).where(eq(users.id, user.id));
      return current.memberCode as string;
    },
    random,
  );
}
