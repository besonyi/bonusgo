import type { CustomerSummary } from '@bonusgo/shared';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/client';
import { cards, discountPrograms, pointsPrograms, rewardWallets, stampPrograms } from '../db/schema';
import { summarize, type CardState } from '../stamping/engine';
import { summarizeDiscount, summarizePoints, type Wallet } from './engine';

type Executor = Pick<Db, 'select'>;

const NO_WALLET: Wallet = { spentMinor: 0, points: 0, lastPurchaseAt: null };

/**
 * What one customer holds at each of several businesses, keyed by business id. Five queries however many
 * businesses; the same figures `buildSummary` gives for one. A business without programmes gets an all-null summary.
 */
export async function buildSummaries(
  db: Executor,
  businessIds: string[],
  customerId: string,
  now: Date,
): Promise<Map<string, CustomerSummary>> {
  const result = new Map<string, CustomerSummary>();
  if (businessIds.length === 0) return result;

  const [stampRows, discountRows, pointRows, cardRows, walletRows] = await Promise.all([
    db.select().from(stampPrograms).where(inArray(stampPrograms.businessId, businessIds)),
    db.select().from(discountPrograms).where(inArray(discountPrograms.businessId, businessIds)),
    db.select().from(pointsPrograms).where(inArray(pointsPrograms.businessId, businessIds)),
    db
      .select({ businessId: cards.businessId, id: cards.id, stamps: cards.stamps, target: cards.target, status: cards.status, createdAt: cards.createdAt })
      .from(cards)
      .where(and(eq(cards.userId, customerId), inArray(cards.businessId, businessIds)))
      .orderBy(asc(cards.createdAt), asc(cards.id)),
    db
      .select({
        businessId: rewardWallets.businessId,
        spentMinor: rewardWallets.spentMinor,
        points: rewardWallets.points,
        lastPurchaseAt: rewardWallets.lastPurchaseAt,
      })
      .from(rewardWallets)
      .where(and(eq(rewardWallets.userId, customerId), inArray(rewardWallets.businessId, businessIds))),
  ]);

  const stampsBy = new Map(stampRows.map((r) => [r.businessId, r]));
  const discountBy = new Map(discountRows.map((r) => [r.businessId, r]));
  const pointsBy = new Map(pointRows.map((r) => [r.businessId, r]));
  const walletBy = new Map(walletRows.map((r) => [r.businessId, r]));
  const cardsBy = new Map<string, CardState[]>();
  for (const { businessId, ...card } of cardRows) cardsBy.set(businessId, [...(cardsBy.get(businessId) ?? []), card]);

  for (const businessId of businessIds) {
    const wallet = walletBy.get(businessId) ?? NO_WALLET;
    const stamps = stampsBy.get(businessId);
    const discount = discountBy.get(businessId);
    const points = pointsBy.get(businessId);
    result.set(businessId, {
      stamps: stamps
        ? {
            enabled: stamps.enabled,
            progress: summarize(cardsBy.get(businessId) ?? [], stamps.stampsRequired),
            stampName: stamps.stampName,
            rewardTextRo: stamps.rewardTextRo,
            rewardTextRu: stamps.rewardTextRu,
            rewardTextEn: stamps.rewardTextEn,
          }
        : null,
      discount: summarizeDiscount(
        wallet,
        discount ? { enabled: discount.enabled, levels: discount.levels, validityMonths: discount.validityMonths } : null,
        now,
      ),
      points: summarizePoints(wallet, points ? { enabled: points.enabled, percent: points.percent } : null),
    });
  }
  return result;
}
