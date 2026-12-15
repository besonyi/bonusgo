import { LIMITS, parseQr, type ActionResult, type Lookup, type Progress } from '@bonusgo/shared';
import type { ClientErrorCode } from '@/api/client';

export type ScanAction = 'stamp' | 'redeem' | 'undo';

/** The staff member's last action on this customer, while it may still be undone. */
export type LastAction = { kind: 'stamp' | 'redeem'; eventId: string; undoUntil: string };

/** What the result screen reports. `rewardEarned`: this stamp filled a card. */
export type Outcome = { kind: 'stamp'; amount: number; rewardEarned: boolean } | { kind: 'redeem' } | { kind: 'undo' };

/** An action whose answer never told us what happened; "Try again" resends it under the same key. */
export type Retry = { action: ScanAction; amount: number; idempotencyKey: string };

type Result = { last: LastAction | null; progress: Progress | null; outcome: Outcome };

export type ScanState =
  | { step: 'scanning'; notice?: ClientErrorCode }
  | { step: 'lookingUp'; qr: string }
  | { step: 'customer'; lookup: Lookup; picked: number | null; error?: ClientErrorCode; retry?: Retry }
  | {
      step: 'submitting';
      lookup: Lookup;
      action: ScanAction;
      amount: number;
      idempotencyKey: string;
      /** No answer after a while: the screen says it is still trying. */
      slow: boolean;
      isRetry: boolean;
      picked: number | null;
      /** The result the action was started from (Redeem or Undo on the result screen), to go back to on failure. */
      from: Result | null;
    }
  | (Result & {
      step: 'done';
      lookup: Lookup;
      error?: ClientErrorCode;
      retry?: Retry;
      /** An undo refused on a retry: the first try may have gone through. */
      undoUnsure?: boolean;
    });

export type ScanEvent =
  | { type: 'scanned'; text: string }
  | { type: 'lookupOk'; lookup: Lookup }
  | { type: 'lookupFailed'; code: ClientErrorCode }
  | { type: 'pick'; amount: number }
  | { type: 'submit'; action: ScanAction; idempotencyKey: string; amount?: number }
  | { type: 'stillWaiting' }
  | { type: 'actionOk'; result: ActionResult | { progress: Progress }; kind: ScanAction }
  | { type: 'actionFailed'; code: ClientErrorCode; retryAfterSeconds?: number }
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

type Submitting = Extract<ScanState, { step: 'submitting' }>;

function canSubmit(state: ScanState, action: ScanAction, amount: number): state is Extract<ScanState, { step: 'customer' | 'done' }> {
  if (state.step === 'customer') {
    if (action === 'stamp') return Number.isInteger(amount) && amount >= 1 && amount <= LIMITS.maxStampsPerScan;
    return action === 'redeem' && (state.lookup.progress?.readyRewards ?? 0) > 0;
  }
  if (state.step === 'done') {
    if (action === 'undo') return state.last !== null;
    return action === 'redeem' && (state.progress?.readyRewards ?? 0) > 0;
  }
  return false;
}

/** Back to where the action was started, optionally with what went wrong. */
function backFrom(state: Submitting, patch: { error?: ClientErrorCode; retry?: Retry; lookup?: Lookup } = {}): ScanState {
  const lookup = patch.lookup ?? state.lookup;
  const problem = { ...(patch.error ? { error: patch.error } : {}), ...(patch.retry ? { retry: patch.retry } : {}) };
  if (state.from) return { step: 'done', lookup, ...state.from, progress: lookup.progress, ...problem };
  return { step: 'customer', lookup, picked: state.picked, ...problem };
}

function succeeded(state: Submitting, event: Extract<ScanEvent, { type: 'actionOk' }>): ScanState {
  const { progress } = event.result;
  const before = state.lookup.progress;
  let outcome: Outcome;
  let cooldownSecondsLeft = state.lookup.cooldownSecondsLeft;
  if (event.kind === 'stamp') {
    outcome = { kind: 'stamp', amount: state.amount, rewardEarned: progress.readyRewards > (before?.readyRewards ?? 0) };
    cooldownSecondsLeft = LIMITS.cooldownSeconds;
  } else outcome = { kind: event.kind };
  const last: LastAction | null =
    event.kind !== 'undo' && 'eventId' in event.result
      ? { kind: event.kind, eventId: event.result.eventId, undoUntil: event.result.undoUntil }
      : null;
  return { step: 'done', lookup: { ...state.lookup, progress, cooldownSecondsLeft }, last, progress, outcome };
}

function failed(state: Submitting, event: Extract<ScanEvent, { type: 'actionFailed' }>): ScanState {
  const { code } = event;
  if (isUnsure(code)) {
    const retry: Retry = { action: state.action, amount: state.amount, idempotencyKey: state.idempotencyKey };
    return backFrom(state, { error: code, retry });
  }
  if (BACK_TO_SCANNER.includes(code)) return { step: 'scanning', notice: code };
  if (code === 'cooldown') {
    const cooldownSecondsLeft = event.retryAfterSeconds ?? LIMITS.cooldownSeconds;
    return { step: 'customer', lookup: { ...state.lookup, cooldownSecondsLeft }, picked: null };
  }
  if (state.from && state.action === 'undo' && UNDO_REFUSED.includes(code)) {
    return { step: 'done', lookup: state.lookup, ...state.from, last: null, error: code, undoUnsure: state.isRetry };
  }
  if (code === 'no_reward_ready') {
    const { progress } = state.lookup;
    const lookup = { ...state.lookup, progress: progress && { ...progress, readyRewards: 0 } };
    return backFrom(state, { error: code, lookup });
  }
  return backFrom(state, { error: code });
}

/** Every transition of the scan flow. Pure: requests, haptics and timers live in `useScanFlow`. */
export function scanReducer(state: ScanState, event: ScanEvent): ScanState {
  switch (event.type) {
    case 'scanned':
      if (state.step !== 'scanning') return state;
      return parseQr(event.text) ? { step: 'lookingUp', qr: event.text } : { step: 'scanning', notice: 'unknown_card' };
    case 'lookupOk':
      // A phone lookup answers while the scanner is idle; a scan answers from `lookingUp`.
      if (state.step !== 'lookingUp' && state.step !== 'scanning') return state;
      return { step: 'customer', lookup: event.lookup, picked: null };
    case 'lookupFailed':
      if (state.step !== 'lookingUp' && state.step !== 'scanning') return state;
      return { step: 'scanning', notice: event.code };
    case 'pick': {
      if (state.step !== 'customer' || state.retry) return state;
      const valid = Number.isInteger(event.amount) && event.amount >= 2 && event.amount <= LIMITS.maxStampsPerScan;
      if (!valid) return state;
      return { ...state, picked: state.picked === event.amount ? null : event.amount };
    }
    case 'submit': {
      const amount = event.action === 'stamp' ? (event.amount ?? 1) : 1;
      if (!canSubmit(state, event.action, amount)) return state;
      return {
        step: 'submitting',
        lookup: state.lookup,
        action: event.action,
        amount,
        idempotencyKey: event.idempotencyKey,
        slow: false,
        isRetry: state.retry?.idempotencyKey === event.idempotencyKey,
        picked: state.step === 'customer' ? state.picked : null,
        from: state.step === 'done' ? { last: state.last, progress: state.progress, outcome: state.outcome } : null,
      };
    }
    case 'stillWaiting':
      return state.step === 'submitting' ? { ...state, slow: true } : state;
    case 'actionOk':
      return state.step === 'submitting' ? succeeded(state, event) : state;
    case 'actionFailed':
      return state.step === 'submitting' ? failed(state, event) : state;
    case 'next':
      // Not while an action is in flight: its outcome must be seen.
      return state.step === 'submitting' ? state : { step: 'scanning' };
  }
}
