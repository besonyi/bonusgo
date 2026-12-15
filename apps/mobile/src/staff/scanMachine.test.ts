import { LIMITS, parseBillInput, type CustomerSummary, type Lookup, type Progress, type VisitResult } from '@bonusgo/shared';
import { previewVisit, scanReducer, takesBill, typeBill, type BillKey, type ScanEvent, type ScanState } from './scanMachine';

const validQr = `bg1:${'a'.repeat(43)}`;
const progress = (stamps: number, readyRewards = 0): Progress => ({
  stamps,
  target: 10,
  readyRewards,
});
const stampsPart = (p: Progress, enabled = true): CustomerSummary['stamps'] => ({
  enabled,
  progress: p,
  stampName: 'cafea',
  rewardTextRo: 'O cafea',
  rewardTextRu: 'Кофе',
  rewardTextEn: 'A coffee',
});
const discountPart = (percent: number): CustomerSummary['discount'] => ({
  enabled: true,
  percent,
  spentMinor: 320_000,
  levels: [
    { spendMinor: 100_000, percent: 3 },
    { spendMinor: 1_000_000, percent: 5 },
  ],
  nextLevel: { spendMinor: 1_000_000, percent: 5 },
  endsAt: null,
});
const pointsPart = (balance: number): CustomerSummary['points'] => ({
  enabled: true,
  balance,
  percent: 5,
});
const summary = (overrides: Partial<CustomerSummary> = {}): CustomerSummary => ({
  stamps: stampsPart(progress(2)),
  discount: discountPart(3),
  points: pointsPart(84),
  ...overrides,
});
const lookup = (overrides: Partial<Lookup> = {}): Lookup => {
  const s = overrides.summary ?? summary();
  return {
    customer: { id: 'u1', firstName: 'Ana', phoneTail: '456' },
    progress: s.stamps?.progress ?? null,
    summary: s,
    cooldownSecondsLeft: 0,
    billCooldownSecondsLeft: 0,
    ...overrides,
  };
};
const visitResult = (s: CustomerSummary, extra: Partial<VisitResult> = {}): VisitResult => ({
  eventId: 'e1',
  undoUntil: '2026-12-14T10:10:00.000Z',
  summary: s,
  receipt: null,
  rewardEarned: false,
  cooldownSecondsLeft: 120,
  billCooldownSecondsLeft: 0,
  ...extra,
});
const redeemResult = (p: Progress, eventId = 'e2') => ({
  eventId,
  progress: p,
  undoUntil: '2026-12-14T10:10:00.000Z',
});

const run = (events: ScanEvent[], from: ScanState = { step: 'scanning' }) => events.reduce(scanReducer, from);
const customer = (l = lookup()) =>
  run([
    { type: 'scanned', text: validQr },
    { type: 'lookupOk', lookup: l },
  ]);
const keys = (text: string): ScanEvent[] => [...text].map((key) => ({ type: 'billKey', key: key as BillKey }));
const onKeypad = (text: string, l = lookup()) => run([{ type: 'keypad', open: true }, ...keys(text)], customer(l));
const submit = (key = 'k', maxBillMinor: number = LIMITS.maxBillMinorDefault): ScanEvent => ({
  type: 'submit',
  action: 'visit',
  idempotencyKey: key,
  maxBillMinor,
});
const submitting = (key = 'k', l = lookup()) => run([submit(key)], customer(l));
const stamped = (after = summary({ stamps: stampsPart(progress(3)) }), before = lookup()) =>
  run([{ type: 'actionOk', kind: 'visit', result: visitResult(after) }], submitting('k', before));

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
    const busy = submitting();
    expect(scanReducer(busy, { type: 'scanned', text: validQr })).toBe(busy);
    const done = stamped();
    expect(scanReducer(done, { type: 'scanned', text: 'https://example.com' })).toBe(done);
  });

  test('lookup failure returns to scanning with the code', () =>
    expect(
      run([
        { type: 'scanned', text: validQr },
        { type: 'lookupFailed', code: 'unknown_card' },
      ]),
    ).toEqual({ step: 'scanning', notice: 'unknown_card' }));

  test('a lookup answer shows the customer with an empty draft; a code lookup answers from scanning', () => {
    const empty = {
      step: 'customer',
      lookup: lookup(),
      picked: null,
      bill: '',
      usePoints: false,
      keypad: false,
    };
    expect(customer()).toEqual(empty);
    expect(run([{ type: 'lookupOk', lookup: lookup() }])).toEqual(empty);
  });
});

describe('the bill keypad', () => {
  // Review Focus line 1: what each typed bill becomes, in bani.
  test.each([
    ['450', '450', 45_000],
    ['450,5', '450,5', 45_050],
    ['450,50', '450,50', 45_050],
    ['0450', '450', 45_000],
    ['450,505', '450,50', 45_050],
  ])('typing %s shows %s and is %i bani', (typed, shown, minor) => {
    const state = onKeypad(typed);
    expect(state).toMatchObject({ step: 'customer', bill: shown });
    expect(parseBillInput(shown)).toBe(minor);
  });

  test('a third decimal is refused; one comma only; a comma first reads 0,', () => {
    expect(typeBill('450,50', '5')).toBe('450,50');
    expect(typeBill('450,5', ',')).toBe('450,5');
    expect(typeBill('', ',')).toBe('0,');
    expect(typeBill('450', 'back')).toBe('45');
    expect(typeBill('', 'back')).toBe('');
  });

  test('keys do nothing until the keypad step is open; closing it clears the amount and points', () => {
    expect(run(keys('450'), customer())).toMatchObject({ bill: '' });
    const typed = run([{ type: 'togglePoints' }], onKeypad('450'));
    expect(typed).toMatchObject({ bill: '450', usePoints: true });
    expect(run([{ type: 'keypad', open: false }], typed)).toMatchObject({
      keypad: false,
      bill: '',
      usePoints: false,
    });
    expect(run([{ type: 'billClear' }], typed)).toMatchObject({ bill: '' });
  });

  test('opening the keypad while the stamps cool starts the stamps at 0', () => {
    const shown = customer(lookup({ cooldownSecondsLeft: 60 }));
    const open = run([{ type: 'keypad', open: true, stampsCooling: true }, ...keys('450')], shown);
    expect(open).toMatchObject({ keypad: true, picked: 0 });
    expect(run([submit()], open)).toMatchObject({ visit: { stamps: 0, billMinor: 45_000 } });
    expect(run([{ type: 'keypad', open: true, stampsCooling: false }], shown)).toMatchObject({ keypad: true, picked: null });
  });

  test('from the result of a stamp-only visit the keypad opens for the same customer, with 0 stamps', () => {
    const result = stamped();
    const open = run([{ type: 'keypad', open: true, stampsCooling: true }], result);
    expect(open).toMatchObject({ step: 'customer', keypad: true, picked: 0, bill: '', lookup: { customer: { id: 'u1' }, cooldownSecondsLeft: 120 } });
    expect(open).not.toHaveProperty('error');
    expect(run([...keys('450'), submit('k2')], open)).toMatchObject({ step: 'submitting', visit: { stamps: 0, billMinor: 45_000 }, from: null });
  });

  test('the keypad does not open from a result with a receipt, a redemption or a failure', () => {
    const receipt = { billMinor: 45_000, discountPercent: 3, discountMinor: 1_350, pointsUsed: 0, payMinor: 43_650, pointsEarned: 21 };
    const billed = run([{ type: 'actionOk', kind: 'visit', result: visitResult(summary(), { receipt }) }], run([submit()], onKeypad('450')));
    expect(run([{ type: 'keypad', open: true }], billed)).toBe(billed);
    const stampsOnly = stamped(summary({ discount: null, points: null }), lookup({ summary: summary({ discount: null, points: null }) }));
    expect(run([{ type: 'keypad', open: true }], stampsOnly)).toBe(stampsOnly);
  });

  test('a bill is offered when a discount or points programme is on, or the customer holds something (M2)', () => {
    const off = { discount: { ...discountPart(0)!, enabled: false }, points: { ...pointsPart(0)!, enabled: false } };
    const at = (parts: Partial<CustomerSummary>) => lookup({ summary: summary(parts) });
    expect(takesBill(at(off))).toBe(false);
    expect(takesBill(at({ discount: null, points: null }))).toBe(false);
    expect(takesBill(at({ ...off, discount: { ...discountPart(3)!, enabled: false } }))).toBe(true);
    expect(takesBill(at({ ...off, points: { ...pointsPart(12)!, enabled: false } }))).toBe(true);
    expect(takesBill(at({ ...off, discount: discountPart(0) }))).toBe(true);
    expect(takesBill(at({ ...off, points: { ...pointsPart(0)!, enabled: true } }))).toBe(true);
    const shown = customer(at(off));
    expect(run([{ type: 'keypad', open: true }], shown)).toBe(shown);
  });

  test('a shop without discount or points has no keypad step', () => {
    const shown = customer(lookup({ summary: summary({ discount: null, points: null }) }));
    expect(run([{ type: 'keypad', open: true }], shown)).toBe(shown);
  });

  test('a bill over the ceiling is not sent', () => {
    const typed = onKeypad('10001');
    expect(scanReducer(typed, submit('k', 1_000_000))).toBe(typed);
    expect(run([submit('k', 1_000_100)], typed)).toMatchObject({
      step: 'submitting',
      visit: { billMinor: 1_000_100 },
    });
  });

  test('confirming with nothing typed sends nothing', () => {
    const open = onKeypad('');
    expect(scanReducer(open, submit())).toBe(open);
  });
});

describe('the preview', () => {
  test('discount and amount to collect follow the typed bill (ruling 3)', () =>
    expect(previewVisit(lookup(), '450', false)).toEqual({
      billMinor: 45_000,
      discountPercent: 3,
      discountMinor: 1_350,
      pointsCap: 84,
      pointsUsed: 0,
      payMinor: 43_650,
      pointsEarned: 21,
    }));

  test('paying with points caps at the amount to collect (ruling 4)', () => {
    const rich = lookup({ summary: summary({ points: pointsPart(500) }) });
    // 100 MDL − 3 % = 97 MDL: at most 97 points, though the customer holds 500.
    expect(previewVisit(rich, '100', true)).toMatchObject({
      pointsCap: 97,
      pointsUsed: 97,
      payMinor: 0,
      pointsEarned: 0,
    });
    expect(previewVisit(rich, '100,99', true)).toMatchObject({
      discountMinor: 303,
      pointsUsed: 97,
      payMinor: 96,
    });
  });

  test('a switched-off points programme earns nothing, but the balance can still be spent', () => {
    const off = lookup({
      summary: summary({ points: { enabled: false, balance: 10, percent: 5 } }),
    });
    expect(previewVisit(off, '450', true)).toMatchObject({
      pointsUsed: 10,
      pointsEarned: 0,
    });
  });
});

describe('what one confirmation sends', () => {
  test('the stamp button sends a visit of one stamp', () =>
    expect(submitting('k')).toMatchObject({
      step: 'submitting',
      action: 'visit',
      idempotencyKey: 'k',
      visit: { stamps: 1 },
    }));

  test('the picked stamps go out; the stepper stays within 1..max', () => {
    const picked = run([{ type: 'pick', amount: 3 }], customer());
    expect(run([submit()], picked)).toMatchObject({ visit: { stamps: 3 } });
    expect(run([{ type: 'pick', amount: LIMITS.maxStampsPerScan + 1 }], customer())).toMatchObject({ picked: null });
    expect(run([{ type: 'pick', amount: 0 }], customer())).toMatchObject({
      picked: null,
    });
  });

  test('stamp and bill go out as one visit, with points capped at the amount to collect', () => {
    const rich = lookup({ summary: summary({ points: pointsPart(500) }) });
    const ready = run(
      [{ type: 'pick', amount: 2 }, { type: 'keypad', open: true }, ...keys('100'), { type: 'togglePoints' }],
      customer(rich),
    );
    expect(run([submit()], ready)).toMatchObject({
      visit: { stamps: 2, billMinor: 10_000, pointsToUse: 97 },
    });
  });

  test('with the stamp programme off or absent a bill goes out with no stamps', () => {
    for (const stamps of [null, stampsPart(progress(2), false)]) {
      const l = lookup({ summary: summary({ stamps }) });
      expect(run([submit()], onKeypad('450', l))).toMatchObject({
        visit: { stamps: 0, billMinor: 45_000 },
      });
      // And there is no stamp-only visit to send.
      const shown = customer(l);
      expect(scanReducer(shown, submit())).toBe(shown);
    }
  });

  test('no points are sent unless asked for', () =>
    expect(run([submit()], onKeypad('450'))).toEqual(expect.objectContaining({ visit: { stamps: 1, billMinor: 45_000 } })));

  test('a second submit while one is in flight changes nothing', () => {
    const busy = submitting('k');
    expect(scanReducer(busy, submit('other'))).toBe(busy);
    expect(scanReducer(busy, { type: 'next' })).toBe(busy);
    expect(scanReducer(busy, { type: 'billKey', key: '1' })).toBe(busy);
  });

  test('redeem and undo are refused when they make no sense', () => {
    const shown = customer();
    expect(
      scanReducer(shown, {
        type: 'submit',
        action: 'redeem',
        idempotencyKey: 'k',
      }),
    ).toBe(shown);
    expect(
      scanReducer(shown, {
        type: 'submit',
        action: 'undo',
        idempotencyKey: 'k',
      }),
    ).toBe(shown);
    expect(scanReducer({ step: 'scanning' }, submit())).toEqual({
      step: 'scanning',
    });
  });

  test('a slow answer is marked as still waiting', () =>
    expect(run([{ type: 'stillWaiting' }], submitting())).toMatchObject({
      slow: true,
    }));
});

describe('results', () => {
  test('a visit → done with the receipt, the new summary and undo info', () => {
    const after = summary({
      stamps: stampsPart(progress(3)),
      points: pointsPart(105),
    });
    const receipt = {
      billMinor: 45_000,
      discountPercent: 3,
      discountMinor: 1_350,
      pointsUsed: 0,
      payMinor: 43_650,
      pointsEarned: 21,
    };
    const done = run(
      [
        {
          type: 'actionOk',
          kind: 'visit',
          result: visitResult(after, { receipt, cooldownSecondsLeft: 75, billCooldownSecondsLeft: 75 }),
        },
      ],
      run([submit()], onKeypad('450')),
    );
    expect(done).toMatchObject({
      step: 'done',
      last: { kind: 'visit', eventId: 'e1' },
      progress: progress(3),
      outcome: { kind: 'visit', stamps: 1, receipt, rewardEarned: false },
      lookup: {
        summary: after,
        progress: progress(3),
        // The server's seconds per kind (M7), not the shared default.
        cooldownSecondsLeft: 75,
        billCooldownSecondsLeft: 75,
      },
    });
  });

  test('a visit that fills the card is marked as earning a reward', () =>
    expect(
      run(
        [
          {
            type: 'actionOk',
            kind: 'visit',
            result: visitResult(summary({ stamps: stampsPart(progress(0, 1)) }), { rewardEarned: true }),
          },
        ],
        submitting(),
      ),
    ).toMatchObject({ outcome: { kind: 'visit', rewardEarned: true } }));

  test('redeem ok → done, the summary follows, and a further redeem or undo may start from there', () => {
    const ready = lookup({
      summary: summary({ stamps: stampsPart(progress(1, 2)) }),
    });
    const busy = run([{ type: 'submit', action: 'redeem', idempotencyKey: 'k' }], customer(ready));
    const done = run(
      [
        {
          type: 'actionOk',
          kind: 'redeem',
          result: redeemResult(progress(1, 1)),
        },
      ],
      busy,
    );
    expect(done).toMatchObject({
      step: 'done',
      last: { kind: 'redeem', eventId: 'e2' },
      outcome: { kind: 'redeem' },
    });
    expect(done).toMatchObject({
      lookup: { summary: { stamps: { progress: progress(1, 1) } } },
    });
    expect(run([{ type: 'submit', action: 'redeem', idempotencyKey: 'k2' }], done)).toMatchObject({ step: 'submitting', action: 'redeem' });
    expect(run([{ type: 'submit', action: 'undo', idempotencyKey: 'k3' }], done)).toMatchObject({ step: 'submitting', action: 'undo' });
  });

  test('undo of a visit takes the summary from the answer; a shop without stamps gets no card', () => {
    const noStamps = lookup({ summary: summary({ stamps: null }) });
    const visited = run(
      [
        {
          type: 'actionOk',
          kind: 'visit',
          result: visitResult(summary({ stamps: null, points: pointsPart(105) })),
        },
      ],
      run([submit()], onKeypad('450', noStamps)),
    );
    const restored = summary({ stamps: null, points: pointsPart(84) });
    const undone = run(
      [
        { type: 'submit', action: 'undo', idempotencyKey: 'k2' },
        {
          type: 'actionOk',
          kind: 'undo',
          result: { progress: null, summary: restored },
        },
      ],
      visited,
    );
    expect(undone).toMatchObject({
      step: 'done',
      last: null,
      progress: null,
      outcome: { kind: 'undo' },
      lookup: { summary: restored, progress: null },
    });
    expect(
      scanReducer(undone, {
        type: 'submit',
        action: 'undo',
        idempotencyKey: 'k3',
      }),
    ).toBe(undone);
  });

  test('next → scanning', () => {
    expect(run([{ type: 'next' }], stamped())).toEqual({ step: 'scanning' });
    expect(run([{ type: 'next' }], customer())).toEqual({ step: 'scanning' });
  });
});

describe('failures', () => {
  test('a lost answer keeps the customer, the draft and the same key and body for retry', () => {
    const sent = run([submit('k')], onKeypad('450'));
    const failed = run([{ type: 'actionFailed', code: 'network' }], sent);
    expect(failed).toMatchObject({
      step: 'customer',
      bill: '450',
      keypad: true,
      error: 'network',
      retry: {
        action: 'visit',
        idempotencyKey: 'k',
        visit: { stamps: 1, billMinor: 45_000 },
      },
    });
    // The draft is frozen until the answer is known.
    expect(scanReducer(failed, { type: 'billKey', key: '9' })).toBe(failed);
    expect(run([submit('k')], failed)).toMatchObject({
      step: 'submitting',
      idempotencyKey: 'k',
      isRetry: true,
      visit: { stamps: 1, billMinor: 45_000 },
    });
  });

  test.each(['generic', 'internal'] as const)('an answer that does not say what happened (%s) is retried with the same key', (code) =>
    expect(run([{ type: 'actionFailed', code }], submitting('k'))).toMatchObject({
      step: 'customer',
      error: code,
      retry: { idempotencyKey: 'k' },
    }),
  );

  test('a refusal ends the attempt: the error shows and there is no key to reuse', () => {
    const refused = run([{ type: 'actionFailed', code: 'program_off' }], submitting('k'));
    expect(refused).toMatchObject({ step: 'customer', error: 'program_off' });
    expect(refused).not.toHaveProperty('retry');
  });

  test('bill_too_high keeps the amount and carries the ceiling the server named', () =>
    expect(
      run(
        [
          {
            type: 'actionFailed',
            code: 'bill_too_high',
            maxBillMinor: 300_000,
          },
        ],
        run([submit()], onKeypad('4500')),
      ),
    ).toMatchObject({
      step: 'customer',
      keypad: true,
      bill: '4500',
      error: 'bill_too_high',
      ceilingMinor: 300_000,
    }));

  test('not_enough_points keeps the customer and the amount, and stops paying with points', () => {
    const sent = run([{ type: 'togglePoints' }, submit()], onKeypad('450'));
    expect(run([{ type: 'actionFailed', code: 'not_enough_points' }], sent)).toMatchObject({
      step: 'customer',
      lookup: { customer: { id: 'u1' } },
      keypad: true,
      bill: '450',
      usePoints: false,
      error: 'not_enough_points',
    });
  });

  test('a key typed after a refusal clears the message; the server ceiling stays and outranks the cached one', () => {
    const refused = run([{ type: 'actionFailed', code: 'bill_too_high', maxBillMinor: 300_000 }], run([submit()], onKeypad('4500')));
    const typed = run([{ type: 'billKey', key: 'back' }], refused);
    expect(typed).not.toHaveProperty('error');
    expect(typed).toMatchObject({ bill: '450', ceilingMinor: 300_000 });
    // 3 000,01 MDL is under the cached 10 000 MDL but over the server's 3 000 MDL: not sent.
    const over = run([{ type: 'billClear' }, ...keys('3000,01')], typed);
    expect(scanReducer(over, submit('k', 1_000_000))).toBe(over);
    expect(run([{ type: 'billKey', key: 'back' }, { type: 'billKey', key: 'back' }, { type: 'billKey', key: 'back' }, submit('k2', 1_000_000)], over)).toMatchObject({
      step: 'submitting',
      visit: { billMinor: 300_000 },
    });
  });

  test('with no ceiling given, the default ceiling applies, not the largest allowed', () => {
    const typed = onKeypad('10000,01');
    expect(scanReducer(typed, { type: 'submit', action: 'visit', idempotencyKey: 'k' })).toBe(typed);
  });

  test('with a bill the stamps may go to 0; without one the stepper stops at 1', () => {
    expect(run([{ type: 'pick', amount: 0 }], customer())).toMatchObject({ picked: null });
    const zero = run([{ type: 'pick', amount: 0 }], onKeypad('450'));
    expect(zero).toMatchObject({ picked: 0 });
    expect(run([submit()], zero)).toMatchObject({ visit: { stamps: 0, billMinor: 45_000 } });
    // Back on the customer screen a stamp-only visit is 1 again.
    expect(run([{ type: 'keypad', open: false }], zero)).toMatchObject({ picked: null, keypad: false });
  });

  test('a bill cooldown refusal is a failure with the bill countdown, and keeps the draft', () => {
    const cooling = run([{ type: 'actionFailed', code: 'cooldown', retryAfterSeconds: 90, cooldownKind: 'bill' }], run([submit()], onKeypad('450')));
    expect(cooling).toMatchObject({
      step: 'customer',
      error: 'cooldown',
      refused: 'bill',
      keypad: true,
      bill: '450',
      picked: null,
      lookup: { cooldownSecondsLeft: 0, billCooldownSecondsLeft: 90 },
    });
    expect(cooling).not.toHaveProperty('retry');
  });

  test('a stamps cooldown refusal on the keypad offers the bill with 0 stamps; nothing is sent by itself', () => {
    const cooling = run([{ type: 'actionFailed', code: 'cooldown', retryAfterSeconds: 80, cooldownKind: 'stamps' }], run([submit()], onKeypad('450')));
    expect(cooling).toMatchObject({
      step: 'customer',
      error: 'cooldown',
      refused: 'stamps',
      keypad: true,
      bill: '450',
      picked: 0,
      lookup: { cooldownSecondsLeft: 80, billCooldownSecondsLeft: 0 },
    });
    expect(run([submit('k2')], cooling)).toMatchObject({ step: 'submitting', visit: { stamps: 0, billMinor: 45_000 } });
  });

  test('a stamps cooldown refusal of a stamp-only visit keeps the stepper as it was', () => {
    const cooling = run([{ type: 'actionFailed', code: 'cooldown', retryAfterSeconds: 80, cooldownKind: 'stamps' }], submitting());
    expect(cooling).toMatchObject({ step: 'customer', refused: 'stamps', keypad: false, picked: null, lookup: { cooldownSecondsLeft: 80 } });
    // A key or a pick clears the refusal with the message.
    expect(run([{ type: 'keypad', open: true }], cooling)).not.toHaveProperty('refused');
  });

  test('without a kind in the answer the refusal is the bill on the keypad, the stamps elsewhere', () => {
    expect(run([{ type: 'actionFailed', code: 'cooldown', retryAfterSeconds: 9 }], run([submit()], onKeypad('450')))).toMatchObject({
      refused: 'bill',
      lookup: { billCooldownSecondsLeft: 9 },
    });
    expect(run([{ type: 'actionFailed', code: 'cooldown', retryAfterSeconds: 9 }], submitting())).toMatchObject({
      refused: 'stamps',
      lookup: { cooldownSecondsLeft: 9 },
    });
  });

  test('not_enough_points also stops offering the old balance', () => {
    const sent = run([{ type: 'togglePoints' }, submit()], onKeypad('450'));
    const refused = run([{ type: 'actionFailed', code: 'not_enough_points' }], sent);
    expect(refused).toMatchObject({ lookup: { summary: { points: { balance: 0 } } }, usePoints: false });
    // Re-ticking is no longer possible, so the refusal cannot repeat.
    expect(run([{ type: 'togglePoints' }], refused)).toBe(refused);
  });

  test('no_reward_ready removes the ready reward so Redeem is not offered again', () => {
    const ready = lookup({
      summary: summary({ stamps: stampsPart(progress(1, 1)) }),
    });
    const busy = run([{ type: 'submit', action: 'redeem', idempotencyKey: 'k' }], customer(ready));
    expect(run([{ type: 'actionFailed', code: 'no_reward_ready' }], busy)).toMatchObject({
      step: 'customer',
      error: 'no_reward_ready',
      lookup: { progress: progress(1, 0) },
    });
  });

  test.each(['forbidden', 'business_not_approved', 'unknown_card'] as const)('%s leaves the customer for the scanner', (code) =>
    expect(run([{ type: 'actionFailed', code }], submitting())).toEqual({
      step: 'scanning',
      notice: code,
    }),
  );

  test('a network failure during undo stays on the result and can be retried', () =>
    expect(
      run(
        [
          { type: 'submit', action: 'undo', idempotencyKey: 'k2' },
          { type: 'actionFailed', code: 'network' },
        ],
        stamped(),
      ),
    ).toMatchObject({
      step: 'done',
      last: { kind: 'visit', eventId: 'e1' },
      error: 'network',
      retry: { action: 'undo', idempotencyKey: 'k2' },
    }));

  test.each(['undo_not_allowed', 'undo_conflict'] as const)('%s stays on the result and stops offering Undo', (code) =>
    expect(
      run(
        [
          { type: 'submit', action: 'undo', idempotencyKey: 'k2' },
          { type: 'actionFailed', code },
        ],
        stamped(),
      ),
    ).toMatchObject({
      step: 'done',
      last: null,
      error: code,
      undoUnsure: false,
    }),
  );

  test('an undo refused on a retry may already have gone through', () =>
    expect(
      run(
        [
          { type: 'submit', action: 'undo', idempotencyKey: 'k2' },
          { type: 'actionFailed', code: 'network' },
          { type: 'submit', action: 'undo', idempotencyKey: 'k2' },
          { type: 'actionFailed', code: 'undo_not_allowed' },
        ],
        stamped(),
      ),
    ).toMatchObject({
      step: 'done',
      last: null,
      error: 'undo_not_allowed',
      undoUnsure: true,
    }));

  test('answers that arrive when nothing is in flight are ignored', () => {
    const shown = customer();
    expect(
      scanReducer(shown, {
        type: 'actionOk',
        kind: 'visit',
        result: visitResult(summary()),
      }),
    ).toBe(shown);
    expect(scanReducer(shown, { type: 'actionFailed', code: 'network' })).toBe(shown);
    expect(scanReducer(shown, { type: 'lookupOk', lookup: lookup() })).toBe(shown);
  });
});
