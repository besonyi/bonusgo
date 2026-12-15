import { LIMITS } from '@bonusgo/shared';
import type { CustomerSummary, DiscountLevel, DiscountProgram, PointsProgram, Receipt } from '@bonusgo/shared';
import { EngineError } from '../stamping/engine';

/** Pure money rules for the discount and points programmes. Integer bani only; no database code. */

export type Wallet = { spentMinor: number; points: number; lastPurchaseAt: Date | null };
export type SerialWallet = { spentMinor: number; points: number; lastPurchaseAt: string | null };
/** `before === null` = the delta creates the row; `after === null` = it deletes the row. `created` is `before === null`. */
export type WalletDelta = { created: boolean; before: SerialWallet | null; after: SerialWallet | null };

export class NotEnoughPoints extends EngineError {
  constructor() {
    super('not enough points');
    this.name = 'NotEnoughPoints';
  }
}

const isCount = (n: number) => Number.isInteger(n) && n >= 0;

const serialize = (w: Wallet): SerialWallet => ({
  spentMinor: w.spentMinor,
  points: w.points,
  lastPurchaseAt: w.lastPurchaseAt ? w.lastPurchaseAt.toISOString() : null,
});
const deserialize = (w: SerialWallet): Wallet => ({
  spentMinor: w.spentMinor,
  points: w.points,
  lastPurchaseAt: w.lastPurchaseAt ? new Date(w.lastPurchaseAt) : null,
});
const sameWallet = (w: Wallet, s: SerialWallet) =>
  w.spentMinor === s.spentMinor &&
  w.points === s.points &&
  (w.lastPurchaseAt ? w.lastPurchaseAt.toISOString() : null) === s.lastPurchaseAt;

/** UTC calendar months, day clamped to the target month's length (Jan 31 + 1 = Feb 28/29); time of day kept. */
export function addMonthsClamped(date: Date, months: number): Date {
  const total = date.getUTCFullYear() * 12 + date.getUTCMonth() + months;
  const year = Math.floor(total / 12);
  const month = total % 12;
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      year,
      month,
      Math.min(date.getUTCDate(), daysInMonth),
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds(),
    ),
  );
}

/**
 * The discount a wallet holds now. `percent` comes from spend against the current levels (so lowering levels
 * recomputes it) and still applies when the programme is off. Once the validity window has passed, spend is
 * treated as 0 (percent 0, `active` false, next level is the first). `active` = a discount applies right now.
 * `endsAt` is the (exclusive) end of the window, or null without validity or without a purchase.
 */
export function discountState(
  wallet: Wallet,
  program: DiscountProgram | null,
  now: Date,
): { percent: number; active: boolean; endsAt: Date | null; nextLevel: DiscountLevel | null } {
  if (!program) return { percent: 0, active: false, endsAt: null, nextLevel: null };
  const endsAt =
    program.validityMonths !== null && wallet.lastPurchaseAt ? addMonthsClamped(wallet.lastPurchaseAt, program.validityMonths) : null;
  const expired = endsAt !== null && now.getTime() >= endsAt.getTime();
  const spent = expired ? 0 : wallet.spentMinor;
  let percent = 0;
  let nextLevel: DiscountLevel | null = null;
  for (const level of program.levels) {
    if (spent >= level.spendMinor) percent = level.percent;
    else {
      nextLevel = level;
      break;
    }
  }
  return { percent, active: !expired && percent > 0, endsAt, nextLevel };
}

export function computePurchase(input: {
  wallet: Wallet;
  walletExists: boolean;
  discount: DiscountProgram | null;
  points: PointsProgram | null;
  billMinor: number;
  pointsToUse: number;
  now: Date;
}): { receipt: Receipt; delta: WalletDelta } {
  const { wallet, walletExists, discount, points, billMinor, pointsToUse, now } = input;
  if (!isCount(billMinor)) throw new EngineError('bill must be a non-negative integer number of bani');
  if (!isCount(pointsToUse)) throw new EngineError('points to use must be a non-negative integer');
  if (pointsToUse > wallet.points) throw new NotEnoughPoints();

  const state = discountState(wallet, discount, now);
  const expired = state.endsAt !== null && now.getTime() >= state.endsAt.getTime();
  const baseSpent = expired ? 0 : wallet.spentMinor;

  const discountMinor = Math.round((billMinor * state.percent) / 100);
  const afterDiscount = billMinor - discountMinor;
  const pointsUsed = Math.min(pointsToUse, Math.floor(afterDiscount / LIMITS.minorPerPoint));
  const payMinor = afterDiscount - pointsUsed * LIMITS.minorPerPoint;
  const pointsEarned = points?.enabled ? Math.floor((payMinor * points.percent) / 10_000) : 0;

  const after: Wallet = {
    spentMinor: discount?.enabled ? baseSpent + billMinor : baseSpent,
    points: wallet.points - pointsUsed + pointsEarned,
    lastPurchaseAt: now,
  };
  return {
    receipt: { billMinor, discountPercent: state.percent, discountMinor, pointsUsed, payMinor, pointsEarned },
    delta: { created: !walletExists, before: walletExists ? serialize(wallet) : null, after: serialize(after) },
  };
}

/** The guarded inverse: before and after swap. The inverse of a created delta deletes the row (`after` null). */
export function invertWalletDelta(d: WalletDelta): WalletDelta {
  return { created: d.after === null, before: d.after, after: d.before };
}

/** `current` null = no wallet row. Returns the new wallet, or null when the delta deletes the row. Throws EngineError on mismatch. */
export function applyWalletDelta(current: Wallet | null, d: WalletDelta): Wallet | null {
  if (d.before === null) {
    if (current !== null) throw new EngineError('wallet already exists');
  } else {
    if (current === null) throw new EngineError('wallet does not exist');
    if (!sameWallet(current, d.before)) throw new EngineError('wallet no longer matches the delta');
  }
  return d.after === null ? null : deserialize(d.after);
}

export function summarizeDiscount(wallet: Wallet, program: DiscountProgram | null, now: Date): CustomerSummary['discount'] {
  if (!program) return null;
  const state = discountState(wallet, program, now);
  const expired = state.endsAt !== null && now.getTime() >= state.endsAt.getTime();
  return {
    enabled: program.enabled,
    percent: state.percent,
    spentMinor: expired ? 0 : wallet.spentMinor,
    levels: program.levels,
    nextLevel: state.nextLevel,
    endsAt: state.endsAt && !expired ? state.endsAt.toISOString() : null,
  };
}

export function summarizePoints(wallet: Wallet, program: PointsProgram | null): CustomerSummary['points'] {
  if (!program) return null;
  return { enabled: program.enabled, balance: wallet.points, percent: program.percent };
}
