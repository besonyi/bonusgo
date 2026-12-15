import {
  LIMITS,
  parseBillInput,
  parseQr,
  type ActionResult,
  type CooldownKind,
  type Lookup,
  type Progress,
  type Receipt,
  type UndoResult,
  type VisitResult,
} from '@bonusgo/shared';
import type { ClientErrorCode } from '@/api/client';

export type ScanAction = 'visit' | 'redeem' | 'undo';

/** The staff member's last action on this customer, while it may still be undone. */
export type LastAction = { kind: 'visit' | 'redeem'; eventId: string; undoUntil: string };

/** What the result screen reports. `rewardEarned`: this visit filled a stamp card. */
export type Outcome =
  | { kind: 'visit'; stamps: number; receipt: Receipt | null; rewardEarned: boolean }
  | { kind: 'redeem' }
  | { kind: 'undo' };

/** What one visit sends besides who, where and the key: the `/visits` body fields. */
export type VisitRequest = { stamps: number; billMinor?: number; pointsToUse?: number };

/** An action whose answer never told us what happened; "Try again" resends it under the same key and body. */
export type Retry = { action: ScanAction; idempotencyKey: string; visit: VisitRequest | null };

/**
 * What the staff member is putting together for this customer before the one confirmation.
 * `picked`: stamps chosen on the stepper (null = the default, 1). `bill`: the keypad text, as typed.
 * `keypad`: the bill amount step is open. `ceilingMinor`: the ceiling a server `bill_too_high` named;
 * it outranks the cached programmes for this customer, so the keypad step checks against it.
 */
export type Draft = { picked: number | null; bill: string; usePoints: boolean; keypad: boolean; ceilingMinor?: number };

type Result = { last: LastAction | null; progress: Progress | null; outcome: Outcome };

export type ScanState =
  | { step: 'scanning'; notice?: ClientErrorCode }
  | { step: 'lookingUp'; qr: string }
  | (Draft & {
      step: 'customer';
      lookup: Lookup;
      error?: ClientErrorCode;
      /** With a `cooldown` error: which kind the server refused. */
      refused?: CooldownKind;
      retry?: Retry;
    })
  | (Draft & {
      step: 'submitting';
      lookup: Lookup;
      action: ScanAction;
      idempotencyKey: string;
      /** The visit being sent; null for a redemption or an undo. */
      visit: VisitRequest | null;
      /** No answer after a while: the screen says it is still trying. */
      slow: boolean;
      isRetry: boolean;
      /** The result the action was started from (Redeem or Undo on the result screen), to go back to on failure. */
      from: Result | null;
    })
  | (Result & {
      step: 'done';
      lookup: Lookup;
      error?: ClientErrorCode;
      retry?: Retry;
      /** An undo refused on a retry: the first try may have gone through. */
      undoUnsure?: boolean;
    });

/** A keypad key: a digit, the decimal comma, or backspace. */
export type BillKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | ',' | 'back';

export type ScanEvent =
  | { type: 'scanned'; text: string }
  | { type: 'lookupOk'; lookup: Lookup }
  | { type: 'lookupFailed'; code: ClientErrorCode }
  | { type: 'pick'; amount: number }
  /** `stampsCooling`: the stamps' countdown on this phone is still running, so the bill starts with 0 stamps. */
  | { type: 'keypad'; open: boolean; stampsCooling?: boolean }
  | { type: 'billKey'; key: BillKey }
  | { type: 'billClear' }
  | { type: 'togglePoints' }
  /** `maxBillMinor`: the business's ceiling; a bill above it is not sent. */
  | { type: 'submit'; action: ScanAction; idempotencyKey: string; maxBillMinor?: number }
  | { type: 'stillWaiting' }
  | { type: 'actionOk'; kind: 'visit'; result: VisitResult }
  | { type: 'actionOk'; kind: 'redeem'; result: ActionResult }
  | { type: 'actionOk'; kind: 'undo'; result: UndoResult }
  | { type: 'actionFailed'; code: ClientErrorCode; retryAfterSeconds?: number; maxBillMinor?: number; cooldownKind?: CooldownKind }
  | { type: 'next' };

/**
 * Answers that do not say whether the action was recorded: no answer at all, one we could not
 * read, or a server fault. Only these keep the idempotency key, so "Try again" can never record
 * the action twice. Every other code is a refusal: nothing was recorded and the attempt is over.
 */
const UNSURE: readonly ClientErrorCode[] = ['network', 'generic', 'internal'];
/** After these there is no customer to act on from this phone. */
const BACK_TO_SCANNER: readonly ClientErrorCode[] = ['forbidden', 'business_not_approved', 'unknown_card', 'unauthenticated'];
const UNDO_REFUSED: readonly ClientErrorCode[] = ['undo_not_allowed', 'undo_conflict'];

export const isUnsure = (code: ClientErrorCode): boolean => UNSURE.includes(code);

/** More whole-lei digits than any ceiling allows (100 000 MDL has six), so an over-ceiling bill can still be shown. */
const MAX_LEI_DIGITS = 7;
const EMPTY_DRAFT: Draft = { picked: null, bill: '', usePoints: false, keypad: false };

/**
 * One key on the bill keypad. The text stays something `parseBillInput` reads: one comma, at most
 * two decimals (a third is refused), no leading zero ("0" then "4" is "4"), a comma first is "0,".
 */
export function typeBill(text: string, key: BillKey): string {
  if (key === 'back') return text.slice(0, -1);
  const comma = text.indexOf(',');
  if (key === ',') return comma >= 0 ? text : text === '' ? '0,' : `${text},`;
  if (comma >= 0) return text.length - comma - 1 >= 2 ? text : text + key;
  if (text === '0') return key;
  return text.length >= MAX_LEI_DIGITS ? text : text + key;
}

export type VisitPreview = {
  /** Null while nothing (or only "0") is typed. */
  billMinor: number | null;
  discountPercent: number;
  discountMinor: number;
  /** The most points this bill can take: the balance, and no more than the lei left after the discount. */
  pointsCap: number;
  pointsUsed: number;
  payMinor: number;
  pointsEarned: number;
};

/**
 * The receipt this bill would give, worked out on the phone as the server will (rulings 3 and 4),
 * so the keypad step shows the discount and the amount to collect while the amount is typed.
 */
export function previewVisit(lookup: Lookup, bill: string, usePoints: boolean): VisitPreview {
  const billMinor = parseBillInput(bill);
  const { discount, points } = lookup.summary;
  const discountPercent = discount?.percent ?? 0;
  if (billMinor === null) {
    return { billMinor, discountPercent, discountMinor: 0, pointsCap: 0, pointsUsed: 0, payMinor: 0, pointsEarned: 0 };
  }
  const discountMinor = Math.round((billMinor * discountPercent) / 100);
  const pointsCap = Math.min(points?.balance ?? 0, Math.floor((billMinor - discountMinor) / LIMITS.minorPerPoint));
  const pointsUsed = usePoints ? pointsCap : 0;
  const payMinor = billMinor - discountMinor - pointsUsed * LIMITS.minorPerPoint;
  const pointsEarned = points?.enabled ? Math.floor((payMinor * points.percent) / 10000) : 0;
  return { billMinor, discountPercent, discountMinor, pointsCap, pointsUsed, payMinor, pointsEarned };
}

/** Stamps a visit gives: the picked amount, else 1; none when the stamp programme is off or absent. */
export const stampsFor = (lookup: Lookup, picked: number | null): number => (lookup.summary.stamps?.enabled ? (picked ?? 1) : 0);

/**
 * A bill can be typed when the business runs a discount card or points, or when the customer still
 * holds a discount or points from one that was switched off (they still apply). A bill that could
 * change nothing is not offered: it would start the bill cooldown and make an empty shop card (M2).
 */
export function takesBill(lookup: Lookup): boolean {
  const { discount, points } = lookup.summary;
  return discount?.enabled === true || points?.enabled === true || (discount?.percent ?? 0) > 0 || (points?.balance ?? 0) > 0;
}

type Customer = Extract<ScanState, { step: 'customer' }>;
type Submitting = Extract<ScanState, { step: 'submitting' }>;

/** The visit the customer screen would send now, or null when there is nothing valid to send. */
function visitFrom(state: Customer, maxBillMinor: number): VisitRequest | null {
  const stamps = stampsFor(state.lookup, state.picked);
  if (stamps < 0 || stamps > LIMITS.maxStampsPerScan) return null;
  if (!state.keypad) return stamps > 0 ? { stamps } : null;
  // On the keypad step the one confirmation sends the bill, with the stamps of this visit.
  const preview = previewVisit(state.lookup, state.bill, state.usePoints);
  if (preview.billMinor === null || preview.billMinor > maxBillMinor || !takesBill(state.lookup)) return null;
  return { stamps, billMinor: preview.billMinor, ...(preview.pointsUsed > 0 ? { pointsToUse: preview.pointsUsed } : {}) };
}

function canRedeem(state: ScanState): boolean {
  if (state.step === 'customer') return (state.lookup.progress?.readyRewards ?? 0) > 0;
  if (state.step === 'done') return (state.progress?.readyRewards ?? 0) > 0;
  return false;
}

const draftOf = ({ picked, bill, usePoints, keypad, ceilingMinor }: Draft): Draft => ({
  picked,
  bill,
  usePoints,
  keypad,
  ...(ceilingMinor === undefined ? {} : { ceilingMinor }),
});

/** Back to where the action was started, optionally with what went wrong. */
function backFrom(
  state: Submitting,
  patch: { error?: ClientErrorCode; retry?: Retry; lookup?: Lookup; draft?: Partial<Draft> } = {},
): ScanState {
  const lookup = patch.lookup ?? state.lookup;
  const problem = { ...(patch.error ? { error: patch.error } : {}), ...(patch.retry ? { retry: patch.retry } : {}) };
  if (state.from) return { step: 'done', lookup, ...state.from, progress: lookup.progress, ...problem };
  return { step: 'customer', lookup, ...draftOf(state), ...patch.draft, ...problem };
}

function succeeded(state: Submitting, event: Extract<ScanEvent, { type: 'actionOk' }>): ScanState {
  const before = state.lookup;
  let lookup: Lookup;
  let outcome: Outcome;
  let last: LastAction | null = null;
  if (event.kind === 'visit') {
    const { result } = event;
    const progress = result.summary.stamps?.progress ?? null;
    // The server's own seconds per kind (M7): a stamp-only visit leaves the bill free.
    const { cooldownSecondsLeft, billCooldownSecondsLeft } = result;
    lookup = { ...before, progress, summary: result.summary, cooldownSecondsLeft, billCooldownSecondsLeft };
    outcome = { kind: 'visit', stamps: state.visit?.stamps ?? 0, receipt: result.receipt, rewardEarned: result.rewardEarned };
    last = { kind: 'visit', eventId: result.eventId, undoUntil: result.undoUntil };
  } else if (event.kind === 'redeem') {
    const { progress } = event.result;
    const stamps = before.summary.stamps;
    lookup = { ...before, progress, summary: { ...before.summary, stamps: stamps && { ...stamps, progress } } };
    outcome = { kind: 'redeem' };
    last = { kind: 'redeem', eventId: event.result.eventId, undoUntil: event.result.undoUntil };
  } else {
    // The summary, not a bare progress: a shop without stamps has no card to show (ruling 1).
    lookup = { ...before, progress: event.result.progress, summary: event.result.summary };
    outcome = { kind: 'undo' };
  }
  return { step: 'done', lookup, last, progress: lookup.progress, outcome };
}

function failed(state: Submitting, event: Extract<ScanEvent, { type: 'actionFailed' }>): ScanState {
  const { code } = event;
  if (isUnsure(code)) {
    const retry: Retry = { action: state.action, idempotencyKey: state.idempotencyKey, visit: state.visit };
    return backFrom(state, { error: code, retry });
  }
  if (BACK_TO_SCANNER.includes(code)) return { step: 'scanning', notice: code };
  if (code === 'cooldown') {
    // Refused, so nothing is recorded twice: said as a failure, draft kept. The answer names the kind
    // (the bill when both cool); an older server did not, and then what was sent decides.
    const refused: CooldownKind = event.cooldownKind ?? (state.visit?.billMinor !== undefined ? 'bill' : 'stamps');
    const seconds = event.retryAfterSeconds ?? LIMITS.cooldownSeconds;
    const lookup = { ...state.lookup, ...(refused === 'bill' ? { billCooldownSecondsLeft: seconds } : { cooldownSecondsLeft: seconds }) };
    // Only the stamps cool while a bill was sent: the stepper goes to 0 for the cashier to confirm again.
    const draft = refused === 'stamps' && state.keypad ? { ...draftOf(state), picked: 0 } : draftOf(state);
    return { step: 'customer', lookup, ...draft, error: code, refused };
  }
  if (state.from && state.action === 'undo' && UNDO_REFUSED.includes(code)) {
    return { step: 'done', lookup: state.lookup, ...state.from, last: null, error: code, undoUnsure: state.isRetry };
  }
  if (code === 'no_reward_ready') {
    const { progress } = state.lookup;
    const lookup = { ...state.lookup, progress: progress && { ...progress, readyRewards: 0 } };
    return backFrom(state, { error: code, lookup });
  }
  if (code === 'bill_too_high') {
    return backFrom(state, { error: code, draft: event.maxBillMinor === undefined ? {} : { ceilingMinor: event.maxBillMinor } });
  }
  // The balance moved since the lookup: the customer stays, paying with points is switched off, and
  // the old balance is no longer offered, so ticking it again cannot repeat the refusal.
  if (code === 'not_enough_points') {
    const { points } = state.lookup.summary;
    const lookup = points ? { ...state.lookup, summary: { ...state.lookup.summary, points: { ...points, balance: 0 } } } : state.lookup;
    return backFrom(state, { error: code, lookup, draft: { usePoints: false } });
  }
  return backFrom(state, { error: code });
}

/** A change to the draft, allowed only on the customer screen with no unanswered action. */
function editDraft(state: ScanState, change: (state: Customer) => Partial<Draft> | null): ScanState {
  if (state.step !== 'customer' || state.retry) return state;
  const patch = change(state);
  if (!patch) return state;
  const { error: _error, refused: _refused, ...rest } = state;
  return { ...rest, ...patch };
}

/**
 * The bill after a stamp-only visit, from its result screen: the same customer on the keypad step,
 * no rescan. Only when that visit had no bill and a bill can be taken.
 */
function billAfterStamp(state: Extract<ScanState, { step: 'done' }>, stampsCooling: boolean): ScanState {
  const { outcome } = state;
  if (state.error || state.retry || outcome.kind !== 'visit' || outcome.receipt !== null || !takesBill(state.lookup)) return state;
  return { step: 'customer', lookup: state.lookup, ...EMPTY_DRAFT, keypad: true, picked: stampsCooling ? 0 : null };
}

/** Every transition of the scan flow. Pure: requests, haptics and timers live in `useScanFlow`. */
export function scanReducer(state: ScanState, event: ScanEvent): ScanState {
  switch (event.type) {
    case 'scanned':
      if (state.step !== 'scanning') return state;
      return parseQr(event.text) ? { step: 'lookingUp', qr: event.text } : { step: 'scanning', notice: 'unknown_card' };
    case 'lookupOk':
      // A code or phone lookup answers while the scanner is idle; a scan answers from `lookingUp`.
      if (state.step !== 'lookingUp' && state.step !== 'scanning') return state;
      return { step: 'customer', lookup: event.lookup, ...EMPTY_DRAFT };
    case 'lookupFailed':
      if (state.step !== 'lookingUp' && state.step !== 'scanning') return state;
      return { step: 'scanning', notice: event.code };
    case 'pick':
      return editDraft(state, (s) =>
        // With a bill the stamps may go to 0 (a second purchase the same day); a stamp-only visit needs at least 1.
        s.lookup.summary.stamps?.enabled && Number.isInteger(event.amount) && event.amount >= (s.keypad ? 0 : 1) && event.amount <= LIMITS.maxStampsPerScan
          ? { picked: event.amount }
          : null,
      );
    case 'keypad':
      if (state.step === 'done') return event.open ? billAfterStamp(state, event.stampsCooling === true) : state;
      return editDraft(state, (s) =>
        event.open
          ? takesBill(s.lookup)
            ? { keypad: true, ...(event.stampsCooling ? { picked: 0 } : {}) }
            : null
          : { keypad: false, bill: '', usePoints: false, ...(s.picked === 0 ? { picked: null } : {}) },
      );
    case 'billKey':
      return editDraft(state, (s) => (s.keypad ? { bill: typeBill(s.bill, event.key) } : null));
    case 'billClear':
      return editDraft(state, (s) => (s.keypad ? { bill: '' } : null));
    case 'togglePoints':
      return editDraft(state, (s) => (s.keypad && (s.lookup.summary.points?.balance ?? 0) > 0 ? { usePoints: !s.usePoints } : null));
    case 'submit': {
      if (state.step !== 'customer' && state.step !== 'done') return state;
      const isRetry = state.retry?.idempotencyKey === event.idempotencyKey;
      let visit: VisitRequest | null = null;
      if (event.action === 'visit') {
        if (state.step !== 'customer') return state;
        // A retry resends exactly what was sent, under the same key.
        visit = isRetry && state.retry ? state.retry.visit : visitFrom(state, Math.min(event.maxBillMinor ?? LIMITS.maxBillMinorDefault, state.ceilingMinor ?? Infinity));
        if (!visit) return state;
      } else if (event.action === 'redeem') {
        if (!canRedeem(state)) return state;
      } else if (state.step !== 'done' || state.last === null) return state;
      return {
        step: 'submitting',
        lookup: state.lookup,
        action: event.action,
        idempotencyKey: event.idempotencyKey,
        visit,
        slow: false,
        isRetry,
        ...(state.step === 'customer' ? draftOf(state) : EMPTY_DRAFT),
        from: state.step === 'done' ? { last: state.last, progress: state.progress, outcome: state.outcome } : null,
      };
    }
    case 'stillWaiting':
      return state.step === 'submitting' ? { ...state, slow: true } : state;
    case 'actionOk':
      return state.step === 'submitting' && state.action === event.kind ? succeeded(state, event) : state;
    case 'actionFailed':
      return state.step === 'submitting' ? failed(state, event) : state;
    case 'next':
      // Not while an action is in flight: its outcome must be seen.
      return state.step === 'submitting' ? state : { step: 'scanning' };
  }
}
