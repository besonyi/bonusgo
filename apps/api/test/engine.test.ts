import {
  applyDeltas,
  applyRedeem,
  applyStamp,
  EngineError,
  invertDeltas,
  NoRewardReady,
  summarize,
  type CardDelta,
  type CardState,
} from '../src/stamping/engine';

const card = (over: Partial<CardState>): CardState => ({ id: 'c1', stamps: 0, target: 10, status: 'active', createdAt: new Date(0), ...over });
const run = (cards: CardState[], amount: number, bonus = 0, currentTarget = 10) => {
  let n = 0; const deltas = applyStamp(cards, { amount, bonus, currentTarget, newId: () => `n${++n}` });
  return { deltas, after: applyDeltas(cards, deltas, new Date(1)) };
};

test('first stamp creates a card', () => expect(summarize(run([], 1).after, 10)).toEqual({ stamps: 1, target: 10, readyRewards: 0 }));
test('welcome bonus is added', () => expect(summarize(run([], 1, 2).after, 10)).toEqual({ stamps: 3, target: 10, readyRewards: 0 }));
// Ruling 10: the Nth visit is the reward, so a card with target N is ready after N − 1 stamps.
test('the (N − 1)th stamp makes the card ready', () =>
  expect(summarize(run([card({ stamps: 8 })], 1).after, 10)).toEqual({ stamps: 0, target: 10, readyRewards: 1 }));
test('with N = 10 a card holds 9 stamps when ready', () => {
  const { deltas } = run([card({ stamps: 8 })], 1);
  expect(deltas).toMatchObject([{ stampsBefore: 8, stampsAfter: 9, statusAfter: 'ready', target: 10 }]);
});
test('8 stamps of 10 are not yet ready', () =>
  expect(summarize(run([card({ stamps: 7 })], 1).after, 10)).toEqual({ stamps: 8, target: 10, readyRewards: 0 }));
test('extra stamps carry over', () =>
  expect(summarize(run([card({ stamps: 7 })], 5).after, 10)).toEqual({ stamps: 3, target: 10, readyRewards: 1 }));
test('with N = 2 every stamp completes a card', () =>
  expect(summarize(run([], 5, 0, 2).after, 2)).toEqual({ stamps: 0, target: 2, readyRewards: 5 }));
test('a card in progress keeps its old target', () =>
  expect(summarize(run([card({ stamps: 6, target: 10 })], 1, 0, 5).after, 5)).toEqual({ stamps: 7, target: 10, readyRewards: 0 }));
test('the carry-over card uses the new target', () =>
  expect(summarize(run([card({ stamps: 8, target: 10 })], 3, 0, 5).after, 5)).toEqual({ stamps: 2, target: 5, readyRewards: 1 }));

test('redeem takes the oldest ready card', () => {
  const cards = [
    card({ id: 'late', status: 'ready', stamps: 10, createdAt: new Date(20) }),
    card({ id: 'early', status: 'ready', stamps: 10, createdAt: new Date(10) }),
  ];
  const after = applyDeltas(cards, applyRedeem(cards), new Date(30));
  expect(after.find((c) => c.id === 'early')?.status).toBe('redeemed');
  expect(after.find((c) => c.id === 'late')?.status).toBe('ready');
  expect(summarize(after, 10).readyRewards).toBe(1);
});
test('redeem with nothing ready throws', () => expect(() => applyRedeem([card({ stamps: 3 })])).toThrow(NoRewardReady));

test('inverting restores the original', () => {
  const before = [card({ stamps: 8 })]; const { deltas, after } = run(before, 5);
  expect(applyDeltas(after, invertDeltas(deltas), new Date(2))).toEqual(before);   // created cards are removed
});

test('inverting a redeem restores the ready card', () => {
  const before = [card({ status: 'ready', stamps: 10 })];
  const deltas = applyRedeem(before);
  const after = applyDeltas(before, deltas, new Date(1));
  expect(applyDeltas(after, invertDeltas(deltas), new Date(2))).toEqual(before);
});

test('the inverse of a created card has statusAfter null and created false, in reverse order', () => {
  const { deltas } = run([], 12);
  expect(deltas.map((d) => d.created)).toEqual([true, true]);
  const inv = invertDeltas(deltas);
  expect(inv.map((d) => d.cardId)).toEqual(['n2', 'n1']);
  for (const d of inv) {
    expect(d.created).toBe(false);
    expect(d.statusAfter).toBeNull();
  }
});

test('engine functions do not mutate their inputs', () => {
  const cards = [card({ stamps: 8 })];
  const snapshot = structuredClone(cards);
  const { deltas } = run(cards, 5);
  const deltasSnapshot = structuredClone(deltas);
  applyDeltas(cards, deltas, new Date(1));
  invertDeltas(deltas);
  applyRedeem([card({ status: 'ready' })]);
  expect(cards).toEqual(snapshot);
  expect(deltas).toEqual(deltasSnapshot);
});

test('applyDeltas gives a new card id, stamps, target, status and createdAt from now', () => {
  const { after } = run([], 3, 0, 7);
  expect(after).toEqual([{ id: 'n1', stamps: 3, target: 7, status: 'active', createdAt: new Date(1) }]);
});

test('applyDeltas throws on an unknown card id', () => {
  const delta: CardDelta = { cardId: 'nope', created: false, target: 10, stampsBefore: 1, stampsAfter: 2, statusBefore: 'active', statusAfter: 'active' };
  expect(() => applyDeltas([card({ stamps: 1 })], [delta], new Date(1))).toThrow(EngineError);
});

test('applyDeltas throws when the card stamps differ from stampsBefore', () => {
  const { deltas } = run([card({ stamps: 3 })], 1);
  expect(() => applyDeltas([card({ stamps: 4 })], deltas, new Date(1))).toThrow(EngineError);
});

test('applyDeltas throws when the card status differs from statusBefore', () => {
  const deltas = applyRedeem([card({ status: 'ready', stamps: 10 })]);
  expect(() => applyDeltas([card({ status: 'redeemed', stamps: 10 })], deltas, new Date(1))).toThrow(EngineError);
});

test('an undo that no longer applies throws', () => {
  const before = [card({ stamps: 7 })];
  const { deltas, after } = run(before, 1);
  const moved = run(after, 1).after;
  expect(() => applyDeltas(moved, invertDeltas(deltas), new Date(2))).toThrow(EngineError);
});

test.each([
  [0, 0], [-1, 2], [1, -1], [1.5, 0], [1, 0.5], [Number.NaN, 0],
])('applyStamp rejects amount %s bonus %s', (amount, bonus) => {
  expect(() => run([], amount, bonus)).toThrow(EngineError);
});

test('applyStamp rejects a currentTarget below 1', () => {
  expect(() => run([], 1, 0, 0)).toThrow(EngineError);
});

test('applyStamp throws when more than one card is active', () => {
  expect(() => run([card({ id: 'a' }), card({ id: 'b' })], 1)).toThrow(EngineError);
});

test('a card at N − 1 from before ruling 10 is completed by the next stamp without taking it', () => {
  const { deltas, after } = run([card({ stamps: 9 })], 1);
  expect(deltas[0]).toMatchObject({ stampsBefore: 9, stampsAfter: 9, statusAfter: 'ready' });
  expect(summarize(after, 10)).toEqual({ stamps: 1, target: 10, readyRewards: 1 });
});

test('an active card already at its capacity is treated as full, keeps its stamps, and everything carries onward', () => {
  const { deltas, after } = run([card({ stamps: 12 })], 2, 1);
  expect(deltas[0]).toMatchObject({ cardId: 'c1', statusBefore: 'active', statusAfter: 'ready', stampsBefore: 12, stampsAfter: 12 });
  expect(after.find((c) => c.id === 'c1')?.status).toBe('ready');
  expect(summarize(after, 10)).toEqual({ stamps: 3, target: 10, readyRewards: 1 });
});

test('summarize counts only ready cards and ignores redeemed ones', () => {
  const cards = [
    card({ id: 'r', status: 'ready', stamps: 10 }),
    card({ id: 'd', status: 'redeemed', stamps: 10 }),
    card({ id: 'a', stamps: 4 }),
  ];
  expect(summarize(cards, 10)).toEqual({ stamps: 4, target: 10, readyRewards: 1 });
});

test('summarize with no active card reports 0 and currentTarget', () => {
  expect(summarize([], 6)).toEqual({ stamps: 0, target: 6, readyRewards: 0 });
});
