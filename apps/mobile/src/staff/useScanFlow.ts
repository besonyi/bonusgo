import { LIMITS, type ActionResult, type Lookup, type LookupBody, type Programs, type UndoResult, type VisitResult } from '@bonusgo/shared';
import { useQuery } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, type ClientErrorCode } from '@/api/client';
import { useSession } from '@/auth/session';
import { scanReducer, type BillKey, type ScanAction, type ScanEvent, type ScanState } from './scanMachine';

/** A dead connection is reported as `network` after this long, so the screen never waits for ever. */
const REQUEST_TIMEOUT_MS = 20_000;
/** After this long without an answer the screen says it is still trying. */
const SLOW_AFTER_MS = 8_000;
/** The result returns to the scanner by itself after this long, unless it is touched or shows a receipt. */
const AUTO_NEXT_MS = 8_000;
/** A code held in front of the camera is read many times a second; the same text counts once in this window. */
const SAME_CODE_MS = 2_500;
/** A second tap meant for the stamp button must not act on the result (dismiss it, redeem, undo) before it is seen. */
const RESULT_GUARD_MS = 400;
/** These answers mean the user may no longer stamp here: the profile is reloaded so the tab follows. */
const ACCESS_LOST: readonly ClientErrorCode[] = ['forbidden', 'business_not_approved'];

const codeOf = (error: unknown): ClientErrorCode => (error instanceof ApiError ? error.code : 'generic');
const buzz = (run: () => Promise<unknown>) => void run().catch(() => undefined); // no haptics on this phone: the screen says it all
const success = () => buzz(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
const failure = () => buzz(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
const read = () => buzz(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));

export type LookupProblem = { code: ClientErrorCode; retryAfterSeconds?: number };
/** The business's programmes change rarely; the till reads them once in a while, not per customer. */
const PROGRAMS_STALE_MS = 5 * 60_000;

/** The business's programmes (the bill ceiling, stamps per visit or per item), cached per business. */
export function usePrograms(businessId: string | null) {
  return useQuery({
    queryKey: ['businesses', businessId, 'programs'],
    queryFn: () => api<Programs>(`/businesses/${businessId}/programs`, { timeoutMs: REQUEST_TIMEOUT_MS }),
    enabled: businessId !== null,
    staleTime: PROGRAMS_STALE_MS,
  });
}

/**
 * The scan flow's side effects around `scanReducer`: requests, haptics and timers. `active` is
 * false while the screen is not in front (another tab, app in the background): no timer fires then.
 */
export function useScanFlow(businessId: string | null, locationId: string | null, active: boolean) {
  const { refresh } = useSession();
  const programs = usePrograms(businessId).data ?? null;
  // Until the programmes arrive (or if they cannot be read) the default ceiling applies; the server has the last word.
  const maxBillMinor = programs?.maxBillMinor ?? LIMITS.maxBillMinorDefault;
  const [state, setState] = useState<ScanState>({ step: 'scanning' });
  // The reducer's latest answer, readable at once inside handlers (two taps can land before a render).
  const current = useRef<ScanState>(state);
  const dispatch = useCallback((event: ScanEvent): ScanState => {
    current.current = scanReducer(current.current, event);
    setState(current.current);
    return current.current;
  }, []);

  const lookupNumber = useRef(0);
  const lastRead = useRef<{ text: string; at: number } | null>(null);
  const resultAt = useRef(0);
  const [touched, setTouched] = useState<ScanState | null>(null);
  const [expired, setExpired] = useState<string | null>(null);

  const accessMayBeLost = useCallback(
    (code: ClientErrorCode) => {
      if (ACCESS_LOST.includes(code)) void refresh().catch(() => undefined);
    },
    [refresh],
  );

  const base = businessId && locationId ? `/businesses/${businessId}` : null;

  const reset = useCallback(() => {
    lookupNumber.current += 1; // an answer still on its way belongs to nobody now
    lastRead.current = null; // the same customer may be scanned again
    dispatch({ type: 'next' });
  }, [dispatch]);

  // A different business or location: whatever was on screen belonged to the old one.
  useEffect(() => reset(), [businessId, locationId, reset]);

  const lookup = useCallback(
    async (body: LookupBody): Promise<LookupProblem | null> => {
      if (!base) return { code: 'generic' };
      const mine = ++lookupNumber.current;
      try {
        const found = await api<Lookup>(`${base}/lookup`, { method: 'POST', body, timeoutMs: REQUEST_TIMEOUT_MS });
        if (mine === lookupNumber.current) dispatch({ type: 'lookupOk', lookup: found });
        return null;
      } catch (error) {
        const code = codeOf(error);
        if (mine !== lookupNumber.current) return null;
        failure();
        accessMayBeLost(code);
        return { code, retryAfterSeconds: error instanceof ApiError ? error.retryAfterSeconds : undefined };
      }
    },
    [base, dispatch, accessMayBeLost],
  );

  /** Every code the camera reads comes here; repeats of the same code within a moment count once. */
  const onScanned = useCallback(
    (text: string) => {
      if (current.current.step !== 'scanning') return;
      const now = Date.now();
      if (lastRead.current?.text === text && now - lastRead.current.at < SAME_CODE_MS) return;
      lastRead.current = { text, at: now };
      const next = dispatch({ type: 'scanned', text });
      if (next.step !== 'lookingUp') return failure(); // not a BonusGo code: said on screen, nothing sent
      read();
      void lookup({ qr: text }).then((problem) => {
        if (problem) dispatch({ type: 'lookupFailed', code: problem.code });
      });
    },
    [dispatch, lookup],
  );

  /** By member code or phone. Resolves to what went wrong, for the form to show, or null when the customer is on screen. */
  const lookupBy = useCallback(
    async (body: { code: string } | { phone: string }): Promise<LookupProblem | null> => {
      if (current.current.step !== 'scanning') return null;
      const problem = await lookup(body);
      // Losing access is said on the scanner (or, when the tab goes, by the tabs), not in the form.
      if (problem && ACCESS_LOST.includes(problem.code)) dispatch({ type: 'lookupFailed', code: problem.code });
      return problem;
    },
    [dispatch, lookup],
  );

  const send = useCallback(
    async (action: ScanAction, idempotencyKey: string) => {
      if (!base) return;
      const before = current.current;
      const started = dispatch({ type: 'submit', action, idempotencyKey, maxBillMinor });
      // The reducer refuses a submit while one is in flight, so a second tap never sends a second request.
      if (started === before || started.step !== 'submitting') return;
      const customerId = started.lookup.customer.id;
      const eventId = started.from?.last?.eventId;
      const slow = setTimeout(() => dispatch({ type: 'stillWaiting' }), SLOW_AFTER_MS);
      try {
        const options = { method: 'POST', timeoutMs: REQUEST_TIMEOUT_MS };
        if (started.action === 'visit') {
          const body = { customerId, locationId, idempotencyKey, ...started.visit };
          const result = await api<VisitResult>(`${base}/visits`, { ...options, body });
          resultAt.current = Date.now();
          dispatch({ type: 'actionOk', kind: 'visit', result });
        } else if (started.action === 'redeem') {
          const result = await api<ActionResult>(`${base}/redemptions`, { ...options, body: { customerId, locationId, idempotencyKey } });
          resultAt.current = Date.now();
          dispatch({ type: 'actionOk', kind: 'redeem', result });
        } else {
          const result = await api<UndoResult>(`${base}/events/${eventId}/undo`, options);
          resultAt.current = Date.now();
          dispatch({ type: 'actionOk', kind: 'undo', result });
        }
        success();
      } catch (error) {
        const code = codeOf(error);
        const details =
          error instanceof ApiError ? { retryAfterSeconds: error.retryAfterSeconds, maxBillMinor: error.maxBillMinor, cooldownKind: error.cooldownKind } : {};
        dispatch({ type: 'actionFailed', code, ...details });
        failure();
        accessMayBeLost(code);
      } finally {
        clearTimeout(slow);
      }
    },
    [base, locationId, maxBillMinor, dispatch, accessMayBeLost],
  );

  // One key per tap; "Try again" is the only way an old key is sent again.
  const visit = useCallback(() => void send('visit', randomUUID()), [send]);
  const tooSoon = () => current.current.step === 'done' && Date.now() - resultAt.current < RESULT_GUARD_MS;
  const redeem = useCallback(() => {
    if (!tooSoon()) void send('redeem', randomUUID());
  }, [send]);
  const undo = useCallback(() => {
    if (!tooSoon()) void send('undo', randomUUID());
  }, [send]);
  const retry = useCallback(() => {
    const now = current.current;
    const again = now.step === 'customer' || now.step === 'done' ? now.retry : undefined;
    if (again) void send(again.action, again.idempotencyKey);
  }, [send]);
  const pick = useCallback((amount: number) => void dispatch({ type: 'pick', amount }), [dispatch]);
  /** `stampsCooling`: the stamps' countdown on screen is still running, so a bill opened now starts with 0 stamps. */
  const keypad = useCallback((open: boolean, stampsCooling = false) => void dispatch({ type: 'keypad', open, stampsCooling }), [dispatch]);
  const billKey = useCallback((key: BillKey) => void dispatch({ type: 'billKey', key }), [dispatch]);
  const billClear = useCallback(() => void dispatch({ type: 'billClear' }), [dispatch]);
  const togglePoints = useCallback(() => void dispatch({ type: 'togglePoints' }), [dispatch]);

  const next = useCallback(() => {
    if (!tooSoon()) reset();
  }, [reset]);

  /** Any touch on a result keeps it on screen until the staff member moves on. */
  const touch = useCallback(() => setTouched(current.current), []);

  // A receipt holds the amount to collect and the only Undo: it stays until the cashier moves on (I2).
  const hasReceipt = state.step === 'done' && state.outcome.kind === 'visit' && state.outcome.receipt !== null;
  const settled = state.step === 'done' && !state.error && !hasReceipt;
  useEffect(() => {
    if (!settled || !active || touched === state) return;
    const timer = setTimeout(reset, AUTO_NEXT_MS);
    return () => clearTimeout(timer);
  }, [settled, active, touched, state, reset]);

  // Undo is offered until the server's deadline; it then simply goes away.
  const shownResult = state.step === 'done' ? state : state.step === 'submitting' ? state.from : null;
  const undoUntil = shownResult?.last?.undoUntil ?? null;
  useEffect(() => {
    if (!undoUntil) return;
    const timer = setTimeout(() => setExpired(undoUntil), Math.max(0, new Date(undoUntil).getTime() - Date.now()));
    return () => clearTimeout(timer);
  }, [undoUntil]);

  return {
    state,
    onScanned,
    lookupBy,
    pick,
    keypad,
    billKey,
    billClear,
    togglePoints,
    visit,
    redeem,
    undo,
    retry,
    next,
    touch,
    maxBillMinor,
    stampPer: programs?.stamps?.stampPer ?? 'visit',
    /** The shop's card colour, for its badge in the staff header; null until the programmes are read. */
    inkColor: programs?.inkColor ?? null,
    canUndo: undoUntil !== null && expired !== undoUntil,
    willReturn: settled && touched !== state,
  };
}

export type ScanFlow = ReturnType<typeof useScanFlow>;
