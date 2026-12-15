import { LOCALES, type Locale } from '@bonusgo/shared';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { and, asc, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import type { AppDeps } from '../app';
import { memberships, otpCodes, smsDaily, users } from '../db/schema';
import { AppError } from '../http/errors';
import { MEMBER_CODE_TRIES, MemberCodeExhausted, newMemberCode } from './memberCode';
import { normalizePhone } from './phone';
import { codeSmsText } from './sms';
import { createSession, randomToken } from './sessions';

const CODE_TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MINUTE = 60;
const HOUR = 60 * MINUTE;
const L = {
  perPhoneShort: { count: 3, seconds: 10 * MINUTE },
  perPhoneDay: { count: 5, seconds: 24 * HOUR },
  perDevice: { count: 10, seconds: 24 * HOUR },
  perIp: { count: 30, seconds: HOUR },
};
const TIME_ZONE = 'Europe/Chisinau';

interface Window {
  column: typeof otpCodes.phone | typeof otpCodes.deviceId | typeof otpCodes.ip;
  value: string;
  limit: number;
  seconds: number;
}

export const hashCode = (code: string) => createHash('sha256').update(code).digest('hex');

/** Calendar day (YYYY-MM-DD) in Europe/Chisinau. */
export function chisinauDay(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

type Outcome = { kind: 'sent'; code: string } | { kind: 'cap'; firstAlert: boolean };

export async function requestCode(
  deps: Pick<AppDeps, 'db' | 'clock' | 'sms' | 'alerter' | 'config'>,
  input: { phone: string; locale?: Locale; deviceId: string; ip: string },
): Promise<void> {
  const { db, clock, sms, alerter, config } = deps;

  const phone = normalizePhone(input.phone, config.defaultCountry);
  if (!phone) throw new AppError(400, 'invalid_phone');
  if (!config.smsAllowedPrefixes.some((p) => phone.startsWith(p))) {
    throw new AppError(403, 'country_not_allowed');
  }

  const windows: Window[] = [
    { column: otpCodes.phone, value: phone, limit: L.perPhoneShort.count, seconds: L.perPhoneShort.seconds },
    { column: otpCodes.phone, value: phone, limit: L.perPhoneDay.count, seconds: L.perPhoneDay.seconds },
    { column: otpCodes.deviceId, value: input.deviceId, limit: L.perDevice.count, seconds: L.perDevice.seconds },
    { column: otpCodes.ip, value: input.ip, limit: L.perIp.count, seconds: L.perIp.seconds },
  ];

  const now = clock.now();
  const day = chisinauDay(now);

  const outcome = await db.transaction(async (tx): Promise<Outcome> => {
    // Serialise requests that share a phone, device or IP so that two of them cannot
    // both pass the same limit. Keys are locked in sorted order to avoid deadlocks.
    const keys = [`phone:${phone}`, `device:${input.deviceId}`, `ip:${input.ip}`].sort();
    for (const key of keys) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
    }

    for (const w of windows) {
      const since = new Date(now.getTime() - w.seconds * 1000);
      const counted = await tx
        .select({ createdAt: otpCodes.createdAt })
        .from(otpCodes)
        .where(and(eq(w.column, w.value), gt(otpCodes.createdAt, since)))
        .orderBy(asc(otpCodes.createdAt));
      if (counted.length >= w.limit) {
        const leavesAt = counted[0].createdAt.getTime() + w.seconds * 1000;
        const retryAfterSeconds = Math.max(1, Math.ceil((leavesAt - now.getTime()) / 1000));
        throw new AppError(429, 'rate_limited', { retryAfterSeconds });
      }
    }

    // Atomic: the row is only touched while it is below the cap.
    const bumped = await tx
      .insert(smsDaily)
      .values({ day, count: 1 })
      .onConflictDoUpdate({
        target: smsDaily.day,
        set: { count: sql`${smsDaily.count} + 1` },
        setWhere: sql`${smsDaily.count} < ${config.smsDailyCap}`,
      })
      .returning({ count: smsDaily.count });
    if (bumped.length === 0) {
      const marked = await tx
        .update(smsDaily)
        .set({ alertedAt: now })
        .where(and(eq(smsDaily.day, day), sql`${smsDaily.alertedAt} is null`))
        .returning({ day: smsDaily.day });
      return { kind: 'cap', firstAlert: marked.length > 0 };
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await tx.insert(otpCodes).values({
      phone,
      codeHash: hashCode(code),
      deviceId: input.deviceId,
      ip: input.ip,
      expiresAt: new Date(now.getTime() + CODE_TTL_MS),
      createdAt: now,
    });
    return { kind: 'sent', code };
  });

  if (outcome.kind === 'cap') {
    if (outcome.firstAlert) {
      await alerter.alert(`SMS daily cap of ${config.smsDailyCap} reached for ${day}; login codes are refused until tomorrow.`);
    }
    throw new AppError(503, 'sms_cap_reached');
  }
  // The language the app is showing, then the profile's, then Romanian.
  let locale: Locale = input.locale ?? 'ro';
  if (!input.locale) {
    const [known] = await db.select({ locale: users.locale }).from(users).where(eq(users.phone, phone));
    if ((LOCALES as readonly string[]).includes(known?.locale ?? '')) locale = known!.locale as Locale;
  }
  await sms.send(phone, codeSmsText(outcome.code, locale));
}

type VerifyOutcome =
  | { kind: 'ok'; token: string; isNewUser: boolean }
  | { kind: 'invalid' | 'expired' | 'locked' };

const sameHash = (a: string, b: string) => {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
};

export async function verifyCode(
  deps: Pick<AppDeps, 'db' | 'clock' | 'config'>,
  input: { phone: string; code: string; deviceId: string },
): Promise<{ token: string; isNewUser: boolean }> {
  const { db, clock, config } = deps;
  const phone = normalizePhone(input.phone, config.defaultCountry);
  if (!phone) throw new AppError(400, 'invalid_phone');
  const now = clock.now();

  // Outcomes are returned, not thrown, inside the transaction: a wrong guess must commit
  // its attempt count even though the request fails.
  const outcome = await db.transaction(async (tx): Promise<VerifyOutcome> => {
    // One verification per phone at a time, so attempts and consumption cannot race.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`verify:${phone}`}, 0))`);

    const [row] = await tx
      .select()
      .from(otpCodes)
      .where(and(eq(otpCodes.phone, phone), isNull(otpCodes.consumedAt)))
      .orderBy(desc(otpCodes.createdAt))
      .limit(1);
    if (!row) return { kind: 'invalid' };
    if (row.expiresAt.getTime() <= now.getTime()) return { kind: 'expired' };
    if (row.attempts >= MAX_ATTEMPTS) return { kind: 'locked' };

    if (!sameHash(row.codeHash, hashCode(input.code))) {
      await tx.update(otpCodes).set({ attempts: sql`${otpCodes.attempts} + 1` }).where(eq(otpCodes.id, row.id));
      return { kind: 'invalid' };
    }

    // A used code also voids the older codes still outstanding for this phone.
    await tx
      .update(otpCodes)
      .set({ consumedAt: now })
      .where(and(eq(otpCodes.phone, phone), isNull(otpCodes.consumedAt)));

    // A random code can collide with a concurrent signup; the insert skips on any conflict, so
    // a collision (no row, and no user with this phone) draws a new code instead of failing.
    let user: typeof users.$inferSelect | undefined;
    let isNewUser = false;
    for (let attempt = 0; !user; attempt++) {
      if (attempt >= MEMBER_CODE_TRIES) throw new MemberCodeExhausted();
      const [existing] = await tx.select().from(users).where(eq(users.phone, phone));
      if (existing) {
        user = existing;
        break;
      }
      const [inserted] = await tx
        .insert(users)
        .values({ phone, qrToken: randomToken(), memberCode: await newMemberCode(tx), createdAt: now })
        .onConflictDoNothing()
        .returning();
      if (inserted) {
        user = inserted;
        isNewUser = true;
      }
    }

    await tx
      .update(memberships)
      .set({ userId: user.id, acceptedAt: now })
      .where(and(eq(memberships.invitedPhone, phone), isNull(memberships.userId), isNull(memberships.removedAt)));

    const token = await createSession(tx, { clock, sessionDays: config.sessionDays }, { userId: user.id, deviceId: input.deviceId });
    return { kind: 'ok', token, isNewUser };
  });

  switch (outcome.kind) {
    case 'ok':
      return { token: outcome.token, isNewUser: outcome.isNewUser };
    case 'expired':
      throw new AppError(400, 'code_expired');
    case 'locked':
      throw new AppError(429, 'too_many_attempts');
    case 'invalid':
      throw new AppError(400, 'code_invalid');
  }
}
