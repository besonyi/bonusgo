import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';

/** How long the splash waits for Manrope before the app opens in the system face. */
export const FONT_WAIT_MS = 3000;

/**
 * True once the fonts have loaded, failed, or taken longer than `FONT_WAIT_MS`. A font that is late
 * or missing must never keep the app closed; if it arrives after the wait, text switches to it.
 */
export function useFontsReady(fontMap: Parameters<typeof useFonts>[0]): boolean {
  const [loaded, error] = useFonts(fontMap);
  const [timedOut, setTimedOut] = useState(false);
  const settled = loaded || error != null;
  useEffect(() => {
    if (settled) return;
    const id = setTimeout(() => setTimedOut(true), FONT_WAIT_MS);
    return () => clearTimeout(id);
  }, [settled]);
  return settled || timedOut;
}
