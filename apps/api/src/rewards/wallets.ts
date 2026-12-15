import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import { rewardWallets } from '../db/schema';
import { EngineError } from '../stamping/engine';
import type { Tx } from '../stamping/service';
import type { SerialWallet, Wallet, WalletDelta } from './engine';

type Executor = Pick<Db, 'select'>;
type Owner = { businessId: string; customerId: string };

/** What a customer without a wallet row holds. */
export const EMPTY_WALLET: Wallet = { spentMinor: 0, points: 0, lastPurchaseAt: null };

const ownedBy = (owner: Owner) =>
  and(eq(rewardWallets.businessId, owner.businessId), eq(rewardWallets.userId, owner.customerId));

/** The customer's wallet at the business, or null when there is no row. Read under `lockCustomer` before a change. */
export async function loadWallet(db: Executor, businessId: string, customerId: string): Promise<Wallet | null> {
  const [row] = await db
    .select({ spentMinor: rewardWallets.spentMinor, points: rewardWallets.points, lastPurchaseAt: rewardWallets.lastPurchaseAt })
    .from(rewardWallets)
    .where(ownedBy({ businessId, customerId }));
  return row ?? null;
}

const fromSerial = (w: SerialWallet) => ({
  spentMinor: w.spentMinor,
  points: w.points,
  lastPurchaseAt: w.lastPurchaseAt ? new Date(w.lastPurchaseAt) : null,
});

/** The row still holds exactly the wallet the delta expects. */
const matches = (owner: Owner, w: SerialWallet) =>
  and(
    ownedBy(owner),
    eq(rewardWallets.spentMinor, w.spentMinor),
    eq(rewardWallets.points, w.points),
    w.lastPurchaseAt ? eq(rewardWallets.lastPurchaseAt, new Date(w.lastPurchaseAt)) : isNull(rewardWallets.lastPurchaseAt),
  );

/**
 * Applies a wallet delta to the table, like `persistDeltas` does for cards: `before` null inserts
 * the row, `after` null deletes it, otherwise the row is updated. Every write is guarded by the
 * state the delta expects; a row that no longer matches throws an EngineError.
 */
export async function persistWalletDelta(tx: Tx, delta: WalletDelta, owner: Owner): Promise<void> {
  const { before, after } = delta;
  let touched: unknown[];
  if (before === null) {
    if (after === null) throw new EngineError('wallet delta neither creates nor changes a wallet');
    touched = await tx
      .insert(rewardWallets)
      .values({ userId: owner.customerId, businessId: owner.businessId, ...fromSerial(after) })
      .onConflictDoNothing()
      .returning({ userId: rewardWallets.userId });
  } else if (after === null) {
    touched = await tx.delete(rewardWallets).where(matches(owner, before)).returning({ userId: rewardWallets.userId });
  } else {
    touched = await tx
      .update(rewardWallets)
      .set(fromSerial(after))
      .where(matches(owner, before))
      .returning({ userId: rewardWallets.userId });
  }
  if (touched.length !== 1) throw new EngineError('wallet no longer matches the delta');
}
