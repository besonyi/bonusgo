import { focusManager, QueryClient } from '@tanstack/react-query';
import { AppState } from 'react-native';

/**
 * No automatic retries: offline a retry only delays the error, and every screen offers its own
 * retry (a button, pull to refresh, coming back to the tab or the app).
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

/** React Native has no window focus; coming back to the app counts as focus, so stale data refetches. */
focusManager.setEventListener((setFocused) => {
  const subscription = AppState.addEventListener('change', (state) => setFocused(state === 'active'));
  return () => subscription.remove();
});
