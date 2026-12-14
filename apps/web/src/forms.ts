import { useCallback, useEffect, useRef, useState } from 'react';
import type { z } from 'zod';

/** One message per field that failed, in field order; the message comes from the locale file. */
export function fieldErrors<K extends string>(error: z.ZodError, messages: Record<K, string>): Partial<Record<K, string>> {
  const result: Partial<Record<K, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field === 'string' && field in messages) result[field as K] = messages[field as K];
  }
  return result;
}

/**
 * After a refused submit, moves focus to the first field marked invalid, so the keyboard and
 * screen-reader user lands on it and hears its error.
 */
export function useFocusInvalid<T extends HTMLElement = HTMLFormElement>() {
  const ref = useRef<T>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (attempt > 0) ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [attempt]);
  const focusInvalid = useCallback(() => setAttempt((n) => n + 1), []);
  return { ref, focusInvalid };
}

/**
 * Runs one submission at a time. A second Enter or click that lands before React re-renders the
 * busy button is dropped instead of sending the request twice. Failures are reported by the
 * caller's own error handling, so the returned promise never rejects.
 */
export function useSingleFlight() {
  const running = useRef(false);
  return useCallback(async (task: () => Promise<unknown>): Promise<void> => {
    if (running.current) return;
    running.current = true;
    try {
      await task();
    } catch {
      // Shown by the mutation's onError.
    } finally {
      running.current = false;
    }
  }, []);
}
