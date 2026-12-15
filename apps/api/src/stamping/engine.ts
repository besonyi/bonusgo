import type { Progress } from '@bonusgo/shared';

export type CardStatus = 'active' | 'ready' | 'redeemed';
export type CardState = { id: string; stamps: number; target: number; status: CardStatus; createdAt: Date };
/** null status = the card does not exist before / after the delta. */
export type CardDelta = {
  cardId: string;
  created: boolean;
  target: number;
  stampsBefore: number;
  stampsAfter: number;
  statusBefore: CardStatus | null;
  statusAfter: CardStatus | null;
};

export class EngineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineError';
  }
}

export class NoRewardReady extends EngineError {
  constructor() {
    super('no reward is ready');
    this.name = 'NoRewardReady';
  }
}

const isCount = (n: number) => Number.isInteger(n) && n >= 0;

/**
 * Ruling 10: the Nth visit is the reward. A card with target N holds N − 1 stamps and is ready
 * when it has them; `target` stays N so the last slot can be drawn as the reward.
 */
export const stampsToReady = (target: number) => Math.max(target - 1, 1);

export function applyStamp(
  cards: CardState[],
  input: { amount: number; bonus: number; currentTarget: number; newId: () => string },
): CardDelta[] {
  const { amount, bonus, currentTarget, newId } = input;
  if (!isCount(amount) || !isCount(bonus)) throw new EngineError('amount and bonus must be non-negative integers');
  if (amount + bonus < 1) throw new EngineError('nothing to stamp');
  if (!Number.isInteger(currentTarget) || currentTarget < 1) throw new EngineError('currentTarget must be at least 1');
  const active = cards.filter((c) => c.status === 'active');
  if (active.length > 1) throw new EngineError('more than one active card');

  const deltas: CardDelta[] = [];
  let remaining = amount + bonus;

  const existing = active[0];
  if (existing) {
    // A card already at or above its capacity (from before ruling 10, or corrupt) is treated as
    // full: it keeps its stamps, becomes ready, and every new stamp carries onward.
    const capacity = stampsToReady(existing.target);
    const put = Math.min(Math.max(capacity - existing.stamps, 0), remaining);
    const stampsAfter = existing.stamps + put;
    remaining -= put;
    deltas.push({
      cardId: existing.id,
      created: false,
      target: existing.target,
      stampsBefore: existing.stamps,
      stampsAfter,
      statusBefore: 'active',
      statusAfter: stampsAfter >= capacity ? 'ready' : 'active',
    });
  }

  const capacity = stampsToReady(currentTarget);
  while (remaining > 0) {
    const put = Math.min(capacity, remaining);
    remaining -= put;
    deltas.push({
      cardId: newId(),
      created: true,
      target: currentTarget,
      stampsBefore: 0,
      stampsAfter: put,
      statusBefore: null,
      statusAfter: put >= capacity ? 'ready' : 'active',
    });
  }
  return deltas;
}

export function applyRedeem(cards: CardState[]): CardDelta[] {
  let oldest: CardState | undefined;
  for (const c of cards) {
    if (c.status === 'ready' && (!oldest || c.createdAt.getTime() < oldest.createdAt.getTime())) oldest = c;
  }
  if (!oldest) throw new NoRewardReady();
  return [
    {
      cardId: oldest.id,
      created: false,
      target: oldest.target,
      stampsBefore: oldest.stamps,
      stampsAfter: oldest.stamps,
      statusBefore: 'ready',
      statusAfter: 'redeemed',
    },
  ];
}

export function invertDeltas(deltas: CardDelta[]): CardDelta[] {
  return [...deltas].reverse().map((d) => ({
    cardId: d.cardId,
    created: false,
    target: d.target,
    stampsBefore: d.stampsAfter,
    stampsAfter: d.stampsBefore,
    statusBefore: d.statusAfter,
    statusAfter: d.statusBefore,
  }));
}

export function applyDeltas(cards: CardState[], deltas: CardDelta[], now: Date): CardState[] {
  let result = cards.map((c) => ({ ...c }));
  for (const d of deltas) {
    const index = result.findIndex((c) => c.id === d.cardId);
    if (d.statusBefore === null) {
      if (index !== -1) throw new EngineError(`card ${d.cardId} already exists`);
      if (d.statusAfter === null) throw new EngineError(`delta for ${d.cardId} neither creates nor changes a card`);
      result.push({ id: d.cardId, stamps: d.stampsAfter, target: d.target, status: d.statusAfter, createdAt: now });
      continue;
    }
    const current = result[index];
    if (!current) throw new EngineError(`unknown card ${d.cardId}`);
    if (current.stamps !== d.stampsBefore || current.status !== d.statusBefore) {
      throw new EngineError(`card ${d.cardId} no longer matches the delta`);
    }
    if (d.statusAfter === null) {
      result = result.filter((c) => c.id !== d.cardId);
    } else {
      result[index] = { ...current, stamps: d.stampsAfter, status: d.statusAfter };
    }
  }
  return result;
}

/**
 * `stamps` counts the active card's stamps and `target` is N (ruling 10): the card is ready, and
 * leaves the active slot, at N − 1 stamps, so an active card always shows fewer than N − 1.
 */
export function summarize(cards: CardState[], currentTarget: number): Progress {
  const active = cards.find((c) => c.status === 'active');
  return {
    stamps: active?.stamps ?? 0,
    target: active?.target ?? currentTarget,
    readyRewards: cards.filter((c) => c.status === 'ready').length,
  };
}
