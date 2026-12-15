import { CATEGORY_INK, type Category, type InkColor, type Programs } from '@bonusgo/shared';
import { eq } from 'drizzle-orm';
import type { AppDeps } from '../app';
import type { Db } from '../db/client';
import { businesses, discountPrograms, pointsPrograms, stampPrograms } from '../db/schema';
import { AppError } from '../http/errors';

type Executor = Pick<Db, 'select'>;

/** The ink a business's card is printed in: the owner's pick, else its category's. */
export function resolveInk(category: string, inkColor: string | null): InkColor {
  if (inkColor) return inkColor as InkColor;
  return CATEGORY_INK[category as Category] ?? CATEGORY_INK.other;
}

export async function getPrograms(db: Executor, businessId: string): Promise<Programs> {
  const [business] = await db
    .select({ maxBillMinor: businesses.maxBillMinor, inkColor: businesses.inkColor })
    .from(businesses)
    .where(eq(businesses.id, businessId));
  if (!business) throw new AppError(404, 'not_found');
  const [stamps] = await db.select().from(stampPrograms).where(eq(stampPrograms.businessId, businessId));
  const [discount] = await db.select().from(discountPrograms).where(eq(discountPrograms.businessId, businessId));
  const [points] = await db.select().from(pointsPrograms).where(eq(pointsPrograms.businessId, businessId));
  return {
    stamps: stamps
      ? {
          enabled: stamps.enabled,
          stampName: stamps.stampName,
          stampsRequired: stamps.stampsRequired,
          rewardTextRo: stamps.rewardTextRo,
          rewardTextRu: stamps.rewardTextRu,
          rewardTextEn: stamps.rewardTextEn,
          welcomeBonus: stamps.welcomeBonus,
          stampPer: stamps.stampPer,
        }
      : null,
    discount: discount
      ? { enabled: discount.enabled, levels: discount.levels, validityMonths: discount.validityMonths }
      : null,
    points: points ? { enabled: points.enabled, percent: points.percent } : null,
    maxBillMinor: business.maxBillMinor,
    inkColor: business.inkColor as InkColor | null,
  };
}

/**
 * Saves the three programmes, the bill ceiling and the ink in one transaction. A part sent as
 * null switches an existing programme off; its row and numbers are kept (ruling 6).
 */
export async function setPrograms(
  deps: Pick<AppDeps, 'db' | 'clock'>,
  businessId: string,
  body: Programs,
): Promise<Programs> {
  const now = deps.clock.now();
  await deps.db.transaction(async (tx) => {
    await tx
      .update(businesses)
      .set({ maxBillMinor: body.maxBillMinor, inkColor: body.inkColor })
      .where(eq(businesses.id, businessId));

    if (body.stamps) {
      const values = { ...body.stamps, updatedAt: now };
      await tx
        .insert(stampPrograms)
        .values({ businessId, ...values })
        .onConflictDoUpdate({ target: stampPrograms.businessId, set: values });
    } else {
      await tx.update(stampPrograms).set({ enabled: false, updatedAt: now }).where(eq(stampPrograms.businessId, businessId));
    }

    if (body.discount) {
      const values = { ...body.discount, updatedAt: now };
      await tx
        .insert(discountPrograms)
        .values({ businessId, ...values })
        .onConflictDoUpdate({ target: discountPrograms.businessId, set: values });
    } else {
      await tx.update(discountPrograms).set({ enabled: false, updatedAt: now }).where(eq(discountPrograms.businessId, businessId));
    }

    if (body.points) {
      const values = { ...body.points, updatedAt: now };
      await tx
        .insert(pointsPrograms)
        .values({ businessId, ...values })
        .onConflictDoUpdate({ target: pointsPrograms.businessId, set: values });
    } else {
      await tx.update(pointsPrograms).set({ enabled: false, updatedAt: now }).where(eq(pointsPrograms.businessId, businessId));
    }
  });
  return getPrograms(deps.db, businessId);
}
