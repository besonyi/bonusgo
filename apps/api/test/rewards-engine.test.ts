import type { DiscountProgram, PointsProgram } from '@bonusgo/shared';
import { describe, expect, it } from 'vitest';
import { EngineError } from '../src/stamping/engine';
import {
  addMonthsClamped,
  applyWalletDelta,
  computePurchase,
  discountState,
  invertWalletDelta,
  NotEnoughPoints,
  summarizeDiscount,
  summarizePoints,
  type Wallet,
} from '../src/rewards/engine';

const NOW = new Date('2026-12-15T10:00:00Z');
const empty: Wallet = { spentMinor: 0, points: 0, lastPurchaseAt: null };
const levels = [
  { spendMinor: 100_000, percent: 3 },
  { spendMinor: 300_000, percent: 5 },
];
const discount: DiscountProgram = { enabled: true, levels, validityMonths: null };
const points5: PointsProgram = { enabled: true, percent: 5 };
const buy = (over: Partial<Parameters<typeof computePurchase>[0]>) =>
  computePurchase({ wallet: empty, walletExists: true, discount, points: null, billMinor: 45_000, pointsToUse: 0, now: NOW, ...over });

describe('rewards engine', () => {
  it('no discount before the first level', () => {
    const { receipt, delta } = buy({});
    expect(receipt).toEqual({ billMinor: 45_000, discountPercent: 0, discountMinor: 0, pointsUsed: 0, payMinor: 45_000, pointsEarned: 0 });
    expect(delta.after!.spentMinor).toBe(45_000);
  });

  it('the level reached applies from the next purchase', () => {
    const first = buy({ wallet: { spentMinor: 90_000, points: 0, lastPurchaseAt: null }, billMinor: 20_000 });
    expect(first.receipt.discountMinor).toBe(0);
    expect(first.delta.after!.spentMinor).toBe(110_000);
    const second = buy({ wallet: { spentMinor: 110_000, points: 0, lastPurchaseAt: NOW }, billMinor: 45_000 });
    expect(second.receipt.discountPercent).toBe(3);
    expect(second.receipt.discountMinor).toBe(1_350);
    expect(second.receipt.payMinor).toBe(43_650);
  });

  it('spend counts the bill before discount', () => {
    const { delta } = buy({ wallet: { spentMinor: 110_000, points: 0, lastPurchaseAt: NOW }, billMinor: 45_000 });
    expect(delta.after!.spentMinor).toBe(155_000);
  });

  it('programme off: discount still applies, spend does not grow', () => {
    const { receipt, delta } = buy({
      discount: { ...discount, enabled: false },
      wallet: { spentMinor: 110_000, points: 0, lastPurchaseAt: NOW },
      billMinor: 45_000,
    });
    expect(receipt.discountMinor).toBe(1_350);
    expect(delta.after!.spentMinor).toBe(110_000);
  });

  it('lowering the levels recomputes the percent from spend', () => {
    const lowered: DiscountProgram = {
      enabled: true,
      levels: [{ spendMinor: 200_000, percent: 3 }, { spendMinor: 300_000, percent: 7 }],
      validityMonths: null,
    };
    const state = discountState({ spentMinor: 300_000, points: 0, lastPurchaseAt: NOW }, lowered, NOW);
    expect(state.percent).toBe(7);
    expect(state.nextLevel).toBeNull();
  });

  it('points earned on what is paid, rounded down', () => {
    expect(buy({ discount: null, points: points5, billMinor: 24_000 }).receipt.pointsEarned).toBe(12);
    expect(buy({ discount: null, points: points5, billMinor: 1_999 }).receipt.pointsEarned).toBe(0);
  });

  it('points used come off before earning', () => {
    const { receipt, delta } = buy({
      discount: null,
      points: points5,
      wallet: { spentMinor: 0, points: 84, lastPurchaseAt: null },
      pointsToUse: 84,
    });
    expect(receipt.payMinor).toBe(36_600);
    expect(receipt.pointsUsed).toBe(84);
    expect(receipt.pointsEarned).toBe(18);
    expect(delta.after!.points).toBe(18);
  });

  it('points used are capped at the amount left', () => {
    const { receipt } = buy({
      discount: { enabled: true, levels: [{ spendMinor: 100, percent: 3 }], validityMonths: null },
      points: points5,
      wallet: { spentMinor: 500, points: 900, lastPurchaseAt: NOW },
      pointsToUse: 900,
    });
    expect(receipt.discountMinor).toBe(1_350);
    expect(receipt.pointsUsed).toBe(436);
    expect(receipt.payMinor).toBe(45_000 - 1_350 - 43_600);
  });

  it('more points than the balance throws NotEnoughPoints', () => {
    const run = () => buy({ points: points5, wallet: { spentMinor: 0, points: 10, lastPurchaseAt: null }, pointsToUse: 11 });
    expect(run).toThrow(NotEnoughPoints);
    expect(run).toThrow(EngineError);
  });

  it('points programme off: no earning, spending still works', () => {
    const { receipt } = buy({
      discount: null,
      points: { enabled: false, percent: 5 },
      wallet: { spentMinor: 0, points: 50, lastPurchaseAt: null },
      pointsToUse: 50,
    });
    expect(receipt.pointsUsed).toBe(50);
    expect(receipt.pointsEarned).toBe(0);
    expect(receipt.payMinor).toBe(40_000);
  });

  it('spending points works with no points programme row at all', () => {
    const { receipt } = buy({ discount: null, points: null, wallet: { spentMinor: 0, points: 5, lastPurchaseAt: null }, pointsToUse: 5 });
    expect(receipt.pointsUsed).toBe(5);
  });

  it('validity ends at the clamped month', () => {
    const prog: DiscountProgram = { ...discount, validityMonths: 1 };
    const wallet: Wallet = { spentMinor: 150_000, points: 0, lastPurchaseAt: new Date('2026-01-31T12:00:00Z') };
    expect(addMonthsClamped(wallet.lastPurchaseAt!, 1).toISOString()).toBe('2026-02-28T12:00:00.000Z');
    const before = discountState(wallet, prog, new Date('2026-02-28T11:59:59Z'));
    expect(before.active).toBe(true);
    expect(before.percent).toBe(3);
    const after = discountState(wallet, prog, new Date('2026-02-28T12:00:00Z'));
    expect(after.active).toBe(false);
    expect(after.percent).toBe(0);
  });

  it('addMonthsClamped handles leap years and year boundaries', () => {
    expect(addMonthsClamped(new Date('2028-01-31T00:00:00Z'), 1).toISOString()).toBe('2028-02-29T00:00:00.000Z');
    expect(addMonthsClamped(new Date('2026-12-31T08:30:00Z'), 2).toISOString()).toBe('2027-02-28T08:30:00.000Z');
    expect(addMonthsClamped(new Date('2026-11-30T00:00:00Z'), 3).toISOString()).toBe('2027-02-28T00:00:00.000Z');
    expect(addMonthsClamped(new Date('2026-01-15T00:00:00Z'), 36).toISOString()).toBe('2029-01-15T00:00:00.000Z');
  });

  it('a purchase after the discount ended resets spend first', () => {
    const { receipt, delta } = buy({
      discount: { ...discount, validityMonths: 1 },
      wallet: { spentMinor: 150_000, points: 0, lastPurchaseAt: new Date('2026-01-31T12:00:00Z') },
      billMinor: 45_000,
      now: new Date('2026-02-28T12:00:00Z'),
    });
    expect(receipt.discountMinor).toBe(0);
    expect(delta.after!.spentMinor).toBe(45_000);
  });

  it('zero bill after discount and empty balance are fine', () => {
    const { receipt } = buy({ billMinor: 0, discount: null, points: points5 });
    expect(receipt).toEqual({ billMinor: 0, discountPercent: 0, discountMinor: 0, pointsUsed: 0, payMinor: 0, pointsEarned: 0 });
  });

  it('null programmes leave the wallet spend alone', () => {
    const { delta } = buy({ discount: null, wallet: { spentMinor: 7_000, points: 0, lastPurchaseAt: null } });
    expect(delta.after!.spentMinor).toBe(7_000);
    expect(discountState(empty, null, NOW)).toEqual({ percent: 0, active: false, endsAt: null, nextLevel: null });
  });

  it('walletDelta round-trips', () => {
    const wallet: Wallet = { spentMinor: 110_000, points: 40, lastPurchaseAt: new Date('2026-12-01T09:00:00Z') };
    const { delta } = buy({ wallet, points: points5, pointsToUse: 10 });
    const applied = applyWalletDelta(wallet, delta)!;
    expect(applied.spentMinor).toBe(delta.after!.spentMinor);
    expect(applied.lastPurchaseAt?.toISOString()).toBe(NOW.toISOString());
    expect(applyWalletDelta(applied, invertWalletDelta(delta))).toEqual(wallet);
    expect(() => applyWalletDelta({ ...applied, points: applied.points + 1 }, invertWalletDelta(delta))).toThrow(EngineError);
    expect(() => applyWalletDelta(null, invertWalletDelta(delta))).toThrow(EngineError);
  });

  it('undoing a purchase that created the wallet deletes it', () => {
    const { delta } = buy({ walletExists: false });
    expect(delta.created).toBe(true);
    expect(delta.before).toBeNull();
    const applied = applyWalletDelta(null, delta)!;
    const inverse = invertWalletDelta(delta);
    expect(inverse.after).toBeNull();
    expect(applyWalletDelta(applied, inverse)).toBeNull();
    expect(() => applyWalletDelta(empty, delta)).toThrow(EngineError);
  });

  it('the deletion inverse on a changed wallet throws', () => {
    const { delta } = buy({ walletExists: false });
    const applied = applyWalletDelta(null, delta)!;
    expect(() => applyWalletDelta({ ...applied, points: applied.points + 1 }, invertWalletDelta(delta))).toThrow(EngineError);
    expect(() => applyWalletDelta(null, invertWalletDelta(delta))).toThrow(EngineError);
  });

  it('summaries match the customer summary shape', () => {
    const wallet: Wallet = { spentMinor: 110_000, points: 12, lastPurchaseAt: new Date('2026-12-01T09:00:00Z') };
    expect(summarizeDiscount(wallet, { ...discount, validityMonths: 2 }, NOW)).toEqual({
      enabled: true,
      percent: 3,
      spentMinor: 110_000,
      levels,
      nextLevel: levels[1],
      endsAt: '2027-02-01T09:00:00.000Z',
    });
    expect(summarizeDiscount(wallet, null, NOW)).toBeNull();
    expect(summarizePoints(wallet, points5)).toEqual({ enabled: true, balance: 12, percent: 5 });
    expect(summarizePoints(wallet, null)).toBeNull();
  });
});
