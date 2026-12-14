import * as Brightness from 'expo-brightness';
import { useEffect } from 'react';
import { AppState } from 'react-native';

/**
 * Raises the screen to full brightness while the calling screen is shown, so a scanner reads the
 * code in sunlight, and gives the previous level back on close and whenever the app leaves the
 * foreground. Failures (no permission, unsupported) are ignored: the code still shows.
 */
export function useFullBrightness(): void {
  useEffect(() => {
    let previous: number | null = null;
    let raised = false;
    let wanted = true; // shown and in the foreground

    async function raise() {
      wanted = true;
      try {
        if (previous === null) previous = await Brightness.getBrightnessAsync();
        if (!wanted) return;
        await Brightness.setBrightnessAsync(1);
        raised = true;
        if (!wanted) await restore(); // closed or backgrounded while the call was in flight
      } catch {
        // Keep the screen usable at the current brightness.
      }
    }

    async function restore() {
      wanted = false;
      if (!raised || previous === null) return;
      const level = previous;
      raised = false;
      previous = null; // read again next time: the user may have changed it meanwhile
      try {
        await Brightness.setBrightnessAsync(level);
      } catch {
        // Nothing more we can do; the system resets app brightness when the app closes.
      }
    }

    void raise();
    const subscription = AppState.addEventListener('change', (state) => {
      void (state === 'active' ? raise() : restore());
    });
    return () => {
      subscription.remove();
      void restore();
    };
  }, []);
}
