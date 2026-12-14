import { createHash, randomInt } from 'node:crypto';
import { and, asc, eq, gt, sql } from 'drizzle-orm';
import type { AppDeps } from '../app';
import { otpCodes, smsDaily } from '../db/schema';
import { AppError } from '../http/errors';
import { normalizePhone } from './phone';

const CODE_TTL_MS = 5 * 60 * 1000;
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
  input: { phone: string; deviceId: string; ip: string },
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
  await sms.send(phone, `BonusGo: ${outcome.code}`);
}
