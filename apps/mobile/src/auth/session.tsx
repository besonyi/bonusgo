import type { MeResponse } from '@bonusgo/shared';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { api, ApiError, setUnauthorizedHandler, type ClientErrorCode } from '@/api/client';
import { clearMode, clearToken, getMode, getToken, setMode as storeMode, setToken, type AppMode } from '@/api/credentials';
import { hasChosenLanguage, i18n, type Locale } from '@/i18n';

export type SessionStatus = 'loading' | 'signedOut' | 'needsName' | 'signedIn';

export type Session = {
  status: SessionStatus;
  me: MeResponse | null;
  /** Customer side (tabs) or staff mode (the scanner), as chosen on the sign-in page. Kept on the phone. */
  mode: AppMode;
  /** Set while signed in but the profile could not be loaded yet (e.g. offline at start); `refresh` retries. */
  startupError: ClientErrorCode | null;
  signIn(token: string, mode?: AppMode): Promise<void>;
  /** Moves between the customer side and staff mode without signing in again. */
  setMode(mode: AppMode): Promise<void>;
  signOut(): Promise<void>;
  refresh(): Promise<void>;
  /** Shows a just-issued QR code and its member code at once (the regenerate answer), without waiting for /me. */
  setQr(qr: string, memberCode?: string): void;
};

const SessionContext = createContext<Session | null>(null);

type State = { status: SessionStatus; me: MeResponse | null; startupError: ClientErrorCode | null };

const statusFor = (me: MeResponse): SessionStatus => (me.user.firstName ? 'signedIn' : 'needsName');

/** A language picked on this device before signing in wins; otherwise the profile's language is used. */
async function syncLanguage(me: MeResponse): Promise<MeResponse> {
  if (me.user.locale === i18n.language) return me;
  if (await hasChosenLanguage()) {
    return api<MeResponse>('/me', { method: 'PATCH', body: { locale: i18n.language } });
  }
  await i18n.changeLanguage(me.user.locale satisfies Locale);
  return me;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setStateRaw] = useState<State>({ status: 'loading', me: null, startupError: null });
  const [mode, setModeState] = useState<AppMode>('customer');
  const meRef = useRef<MeResponse | null>(null);
  const setState = useCallback((next: State) => {
    meRef.current = next.me;
    setStateRaw(next);
  }, []);

  const clearLocal = useCallback(async () => {
    await clearToken();
    await clearMode().catch(() => undefined);
    setModeState('customer');
    setState({ status: 'signedOut', me: null, startupError: null });
  }, [setState]);

  /** Loads /me. Before the first success a failure becomes a retry state; after it, the caller gets the error. */
  const load = useCallback(async (options: { syncLanguage: boolean }) => {
    try {
      let me = await api<MeResponse>('/me');
      if (options.syncLanguage) me = await syncLanguage(me);
      setState({ status: statusFor(me), me, startupError: null });
    } catch (error) {
      const code = error instanceof ApiError ? error.code : 'generic';
      if (code === 'unauthenticated') return; // the unauthorized handler has signed the user out
      if (meRef.current) throw error;
      setState({ status: 'loading', me: null, startupError: code });
    }
  }, [setState]);

  useEffect(() => {
    setUnauthorizedHandler(() => void clearLocal());
    void (async () => {
      if (await getToken()) {
        setModeState(await getMode().catch((): AppMode => 'customer'));
        await load({ syncLanguage: false });
      }
      else setState({ status: 'signedOut', me: null, startupError: null });
    })();
    return () => setUnauthorizedHandler(null);
  }, [clearLocal, load, setState]);

  // Back in the app: a new staff invitation, a removal or a suspension shows without logging in again.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active' && meRef.current) void load({ syncLanguage: false }).catch(() => undefined);
    });
    return () => subscription.remove();
  }, [load]);

  const signIn = useCallback(
    async (token: string, next: AppMode = 'customer') => {
      await setToken(token);
      await storeMode(next).catch(() => undefined);
      setModeState(next);
      await load({ syncLanguage: true });
    },
    [load],
  );

  const setMode = useCallback(async (next: AppMode) => {
    await storeMode(next).catch(() => undefined);
    setModeState(next);
  }, []);

  const signOut = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    await clearLocal();
  }, [clearLocal]);

  const refresh = useCallback(() => load({ syncLanguage: false }), [load]);

  const setQr = useCallback(
    (qr: string, memberCode?: string) => {
      const me = meRef.current;
      if (!me) return;
      const user = { ...me.user, qr, ...(memberCode === undefined ? {} : { memberCode }) };
      setState({ status: statusFor(me), me: { ...me, user }, startupError: null });
    },
    [setState],
  );

  const value = useMemo<Session>(
    () => ({ ...state, mode, signIn, setMode, signOut, refresh, setQr }),
    [state, mode, signIn, setMode, signOut, refresh, setQr],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside SessionProvider');
  return session;
}
