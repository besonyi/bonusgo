import { LIMITS, type Lookup, type Progress } from '@bonusgo/shared';
import { scanReducer, type ScanEvent, type ScanState } from './scanMachine';

const validQr = `bg1:${'a'.repeat(43)}`;
const progress = (stamps: number, readyRewards = 0): Progress => ({ stamps, target: 10, readyRewards });
const lookup = (overrides: Partial<Lookup> = {}): Lookup => ({
  customer: { id: 'u1', firstName: 'Ana', phoneTail: '456' },
  progress: progress(2),
  summary: { stamps: null, discount: null, points: null },
  cooldownSecondsLeft: 0,
  ...overrides,
});
const result = (p: Progress, eventId = 'e1') => ({ eventId, progress: p, undoUntil: '2026-12-14T10:10:00.000Z' });

const run = (events: ScanEvent[], from: ScanState = { step: 'scanning' }) => events.reduce(scanReducer, from);
const customer = (l = lookup()) => run([{ type: 'scanned', text: validQr }, { type: 'lookupOk', lookup: l }]);
const submitting = (action: 'stamp' | 'redeem', key = 'k', l = lookup()) =>
  run([{ type: 'submit', action, amount: 1, idempotencyKey: key }], customer(l));
const stamped = (after = progress(3), before = lookup()) =>
  run([{ type: 'actionOk', kind: 'stamp', result: result(after) }], submitting('stamp', 'k', before));

describe('scanning and lookup', () => {
  test('a non-BonusGo QR stays on scanning with a notice', () =>
    expect(scanReducer({ step: 'scanning' }, { type: 'scanned', text: 'https://example.com' })).toEqual({
      step: 'scanning',
      notice: 'unknown_card',
    }));

  test('a valid QR starts a lookup', () =>
    expect(scanReducer({ step: 'scanning' }, { type: 'scanned', text: validQr })).toEqual({ step: 'lookingUp', qr: validQr }));

  test('scans are ignored while a customer is shown', () => {
    const shown = customer();
    expect(scanReducer(shown, { type: 'scanned', text: validQr })).toBe(shown);
    const busy = submitting('stamp');
    expect(scanReducer(busy, { type: 'scanned', text: validQr })).toBe(busy);
    const done = stamped();
    expect(scanReducer(done, { type: 'scanned', text: 'https://example.com' })).toBe(done);
    const looking: ScanState = { step: 'lookingUp', qr: validQr };
    expect(scanReducer(looking, { type: 'scanned', text: validQr })).toBe(looking);
  });

  test('lookup failure returns to scanning with the code', () =>
    expect(run([{ type: 'scanned', text: validQr }, { type: 'lookupFailed', code: 'unknown_card' }])).toEqual({
      step: 'scanning',
      notice: 'unknown_card',
    }));

  test('a lookup answer shows the customer with nothing picked; a phone lookup answers from scanning', () => {
    expect(customer()).toEqual({ step: 'customer', lookup: lookup(), picked: null });
    expect(run([{ type: 'lookupOk', lookup: lookup() }])).toEqual({ step: 'customer', lookup: lookup(), picked: null });
  });

  test('a new scan clears the old notice', () =>
    expect(scanReducer({ step: 'scanning', notice: 'network' }, { type: 'scanned', text: validQr })).toEqual({
      step: 'lookingUp',
      qr: validQr,
    }));
});

describe('picking and submitting', () => {
  test('picking an amount selects it, picking it again clears it, and amounts outside 2..5 are ignored', () => {
    const picked = run([{ type: 'pick', amount: 3 }], customer());
    expect(picked).toMatchObject({ step: 'customer', picked: 3 });
    expect(run([{ type: 'pick', amount: 3 }], picked)).toMatchObject({ picked: null });
    expect(run([{ type: 'pick', amount: LIMITS.maxStampsPerScan + 1 }], customer())).toMatchObject({ picked: null });
    expect(run([{ type: 'pick', amount: 1 }], customer())).toMatchObject({ picked: null });
  });

  test('submit keeps the key and amount; a second submit while one is in flight changes nothing', () => {
    const busy = run([{ type: 'submit', action: 'stamp', amount: 3, idempotencyKey: 'k' }], customer());
    expect(busy).toMatchObject({ step: 'submitting', action: 'stamp', amount: 3, idempotencyKey: 'k', slow: false });
    expect(scanReducer(busy, { type: 'submit', action: 'stamp', amount: 1, idempotencyKey: 'other' })).toBe(busy);
    expect(scanReducer(busy, { type: 'next' })).toBe(busy);
  });

  test('submits that make no sense are refused', () => {
    const shown = customer();
    expect(scanReducer(shown, { type: 'submit', action: 'redeem', idempotencyKey: 'k' })).toBe(shown); // nothing ready
    expect(scanReducer(shown, { type: 'submit', action: 'undo', idempotencyKey: 'k' })).toBe(shown); // nothing to undo
    expect(scanReducer(shown, { type: 'submit', action: 'stamp', amount: 6, idempotencyKey: 'k' })).toBe(shown);
    expect(scanReducer({ step: 'scanning' }, { type: 'submit', action: 'stamp', amount: 1, idempotencyKey: 'k' })).toEqual({
      step: 'scanning',
    });
  });

  test('a slow answer is marked as still waiting', () =>
    expect(run([{ type: 'stillWaiting' }], submitting('stamp'))).toMatchObject({ step: 'submitting', slow: true }));
});

describe('results', () => {
  test('stamp ok → done with undo info', () => {
    const done = stamped(progress(3));
    expect(done).toMatchObject({
      step: 'done',
      last: { kind: 'stamp', eventId: 'e1', undoUntil: '2026-12-14T10:10:00.000Z' },
      progress: progress(3),
      outcome: { kind: 'stamp', amount: 1, rewardEarned: false },
    });
    expect(done).not.toHaveProperty('error');
  });

  test('a stamp that fills the card is marked as earning a reward', () =>
    expect(stamped(progress(0, 1), lookup({ progress: progress(9) }))).toMatchObject({
      outcome: { kind: 'stamp', rewardEarned: true },
    }));

  test('redeem ok → done, and a further redeem or undo may start from there', () => {
    const ready = lookup({ progress: progress(1, 2) });
    const done = run([{ type: 'actionOk', kind: 'redeem', result: result(progress(1, 1), 'e2') }], submitting('redeem', 'k', ready));
    expect(done).toMatchObject({ step: 'done', last: { kind: 'redeem', eventId: 'e2' }, outcome: { kind: 'redeem' } });
    expect(run([{ type: 'submit', action: 'redeem', idempotencyKey: 'k2' }], done)).toMatchObject({ step: 'submitting', action: 'redeem' });
    expect(run([{ type: 'submit', action: 'undo', idempotencyKey: 'k3' }], done)).toMatchObject({ step: 'submitting', action: 'undo' });
  });

  test('undo ok → done with last null', () => {
    const undone = run(
      [
        { type: 'submit', action: 'undo', idempotencyKey: 'k2' },
        { type: 'actionOk', kind: 'undo', result: { progress: progress(2) } },
      ],
      stamped(),
    );
    expect(undone).toMatchObject({ step: 'done', last: null, progress: progress(2), outcome: { kind: 'undo' } });
    // No Undo offered twice: there is nothing left to undo.
    expect(scanReducer(undone, { type: 'submit', action: 'undo', idempotencyKey: 'k3' })).toBe(undone);
  });

  test('next → scanning', () => {
    expect(run([{ type: 'next' }], stamped())).toEqual({ step: 'scanning' });
    expect(run([{ type: 'next' }], customer())).toEqual({ step: 'scanning' });
    expect(run([{ type: 'next' }], { step: 'lookingUp', qr: validQr })).toEqual({ step: 'scanning' });
  });
});

describe('failures', () => {
  test('network failure keeps the customer and the same key for retry', () => {
    const failed = run([{ type: 'actionFailed', code: 'network' }], submitting('stamp', 'k'));
    expect(failed).toMatchObject({
      step: 'customer',
      lookup: lookup(),
      error: 'network',
      retry: { action: 'stamp', amount: 1, idempotencyKey: 'k' },
    });
    expect(run([{ type: 'submit', action: 'stamp', amount: 1, idempotencyKey: 'k' }], failed)).toMatchObject({
      step: 'submitting',
      idempotencyKey: 'k',
      isRetry: true,
    });
  });

  test.each(['generic', 'internal'] as const)('an answer that does not say what happened (%s) is retried with the same key', (code) =>
    expect(run([{ type: 'actionFailed', code }], submitting('stamp', 'k'))).toMatchObject({
      step: 'customer',
      error: code,
      retry: { idempotencyKey: 'k' },
    }));

  test('a refusal ends the attempt: the error shows and there is no key to reuse', () => {
    const refused = run([{ type: 'actionFailed', code: 'self_stamp_forbidden' }], submitting('stamp', 'k'));
    expect(refused).toMatchObject({ step: 'customer', error: 'self_stamp_forbidden' });
    expect(refused).not.toHaveProperty('retry');
  });

  test('cooldown from the stamp call becomes the cooldown state, not an error', () => {
    const cooling = run([{ type: 'actionFailed', code: 'cooldown', retryAfterSeconds: 90 }], submitting('stamp'));
    expect(cooling).toEqual({ step: 'customer', lookup: lookup({ cooldownSecondsLeft: 90 }), picked: null });
    const unknownWait = run([{ type: 'actionFailed', code: 'cooldown' }], submitting('stamp'));
    expect(unknownWait).toMatchObject({ lookup: { cooldownSecondsLeft: LIMITS.cooldownSeconds } });
  });

  test('no_reward_ready removes the ready reward so Redeem is not offered again', () => {
    const ready = lookup({ progress: progress(1, 1) });
    expect(run([{ type: 'actionFailed', code: 'no_reward_ready' }], submitting('redeem', 'k', ready))).toMatchObject({
      step: 'customer',
      error: 'no_reward_ready',
      lookup: { progress: progress(1, 0) },
    });
  });

  test.each(['forbidden', 'business_not_approved', 'unknown_card'] as const)('%s leaves the customer for the scanner', (code) =>
    expect(run([{ type: 'actionFailed', code }], submitting('stamp'))).toEqual({ step: 'scanning', notice: code }));

  test('a network failure during undo stays on the result and can be retried', () => {
    const failed = run(
      [
        { type: 'submit', action: 'undo', idempotencyKey: 'k2' },
        { type: 'actionFailed', code: 'network' },
      ],
      stamped(),
    );
    expect(failed).toMatchObject({
      step: 'done',
      last: { kind: 'stamp', eventId: 'e1' },
      progress: progress(3),
      error: 'network',
      retry: { action: 'undo', idempotencyKey: 'k2' },
    });
  });

  test.each(['undo_not_allowed', 'undo_conflict'] as const)('%s stays on the result and stops offering Undo', (code) => {
    const refused = run(
      [
        { type: 'submit', action: 'undo', idempotencyKey: 'k2' },
        { type: 'actionFailed', code },
      ],
      stamped(),
    );
    expect(refused).toMatchObject({ step: 'done', last: null, progress: progress(3), error: code, undoUnsure: false });
  });

  test('an undo refused on a retry may already have gone through', () => {
    const refused = run(
      [
        { type: 'submit', action: 'undo', idempotencyKey: 'k2' },
        { type: 'actionFailed', code: 'network' },
        { type: 'submit', action: 'undo', idempotencyKey: 'k2' },
        { type: 'actionFailed', code: 'undo_not_allowed' },
      ],
      stamped(),
    );
    expect(refused).toMatchObject({ step: 'done', last: null, error: 'undo_not_allowed', undoUnsure: true });
  });

  test('a new action after a failure clears the error', () => {
    const failed = run([{ type: 'actionFailed', code: 'network' }], submitting('stamp', 'k'));
    const done = run(
      [
        { type: 'submit', action: 'stamp', amount: 1, idempotencyKey: 'k' },
        { type: 'actionOk', kind: 'stamp', result: result(progress(3)) },
      ],
      failed,
    );
    expect(done).not.toHaveProperty('error');
    expect(done).not.toHaveProperty('retry');
  });

  test('answers that arrive when nothing is in flight are ignored', () => {
    const shown = customer();
    expect(scanReducer(shown, { type: 'actionOk', kind: 'stamp', result: result(progress(3)) })).toBe(shown);
    expect(scanReducer(shown, { type: 'actionFailed', code: 'network' })).toBe(shown);
    expect(scanReducer(shown, { type: 'lookupOk', lookup: lookup() })).toBe(shown);
  });
});
