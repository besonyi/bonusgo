import type { ShopCard } from '@bonusgo/shared';

type Summary = ShopCard['summary'];
type StampsPart = NonNullable<Summary['stamps']>;
type DiscountPart = NonNullable<Summary['discount']>;
type PointsPart = NonNullable<Summary['points']>;

export type ReadyItem = { card: ShopCard; stamps: StampsPart };
export type DiscountItem = { card: ShopCard; discount: DiscountPart };
export type PointsItem = { card: ShopCard; points: PointsPart };
export type AlmostItem =
  | { kind: 'stamps'; card: ShopCard; stamps: StampsPart; left: number }
  | { kind: 'discount'; card: ShopCard; discount: DiscountPart; nextLevel: NonNullable<DiscountPart['nextLevel']>; leftMinor: number };

export type RewardSections = {
  ready: ReadyItem[];
  discounts: DiscountItem[];
  points: PointsItem[];
  almost: AlmostItem[];
};

/** "Almost there" for stamps: at most this many stamps before the reward is ready. */
export const ALMOST_STAMPS = 2;
/** "Almost there" for a discount: the spend still missing is at most this share of the next level's spend. */
export const ALMOST_DISCOUNT_SHARE = 0.2;

/**
 * Ruling 5: a discount ends at `endsAt`, exclusive. The server zeroes an ended percent, but an
 * answer loaded before that moment and still on screen does not know it yet.
 */
export function discountEnded(discount: DiscountPart, now: Date): boolean {
  return discount.endsAt !== null && new Date(discount.endsAt).getTime() <= now.getTime();
}

/** Stamps still needed before the reward is ready: ruling 10, ready after N − 1 stamps. */
export const stampsLeft = (stamps: StampsPart) => stamps.progress.target - 1 - stamps.progress.stamps;

/**
 * Sorts the shop cards into the Rewards tab's sections (mock-up L2-Rewards), in the server's order:
 * ready stamp rewards; discounts that apply now; points to spend; stamp cards one or two visits
 * from the reward and discounts within a fifth of the next level. A switched-off programme keeps
 * what was earned (ruling 6), but promises nothing more: no "almost there" for it.
 */
export function rewardSections(cards: ShopCard[], now: Date): RewardSections {
  const sections: RewardSections = { ready: [], discounts: [], points: [], almost: [] };
  const almostDiscounts: AlmostItem[] = [];
  for (const card of cards) {
    const { stamps, discount, points } = card.summary;
    if (stamps && stamps.progress.readyRewards > 0) sections.ready.push({ card, stamps });
    else if (stamps?.enabled) {
      const left = stampsLeft(stamps);
      if (left >= 1 && left <= ALMOST_STAMPS) sections.almost.push({ kind: 'stamps', card, stamps, left });
    }

    const ended = discount ? discountEnded(discount, now) : true;
    if (discount && !ended && discount.percent > 0) sections.discounts.push({ card, discount });
    // An ended discount's spend starts again at the next purchase (ruling 5): nothing is near.
    if (discount && !ended && discount.enabled && discount.nextLevel) {
      const leftMinor = discount.nextLevel.spendMinor - discount.spentMinor;
      if (leftMinor > 0 && leftMinor <= discount.nextLevel.spendMinor * ALMOST_DISCOUNT_SHARE) {
        almostDiscounts.push({ kind: 'discount', card, discount, nextLevel: discount.nextLevel, leftMinor });
      }
    }

    if (points && points.balance > 0) sections.points.push({ card, points });
  }
  // Stamp cards first, as in the mock-up; each group keeps the server's order.
  sections.almost.push(...almostDiscounts);
  return sections;
}

export const isEmpty = (s: RewardSections) => s.ready.length + s.discounts.length + s.points.length + s.almost.length === 0;
