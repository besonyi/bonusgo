import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createQueryClient } from '@/api/queryClient';
import { SessionProvider, useSession } from '@/auth/session';
import { Splash } from '@/auth/Splash';
import { initLanguage } from '@/i18n';
import { useFontsReady } from '@/theme/useFontsReady';
import { useTheme } from '@/theme/useTheme';

// The native splash stays up until Manrope is ready (at most FONT_WAIT_MS), so text is not redrawn in another face.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/** Only the weights the type scale uses (tokens.ts `fonts`); each is its own family. */
const MANROPE = {
  Manrope_500Medium: require('@expo-google-fonts/manrope/500Medium/Manrope_500Medium.ttf'),
  Manrope_600SemiBold: require('@expo-google-fonts/manrope/600SemiBold/Manrope_600SemiBold.ttf'),
  Manrope_700Bold: require('@expo-google-fonts/manrope/700Bold/Manrope_700Bold.ttf'),
  Manrope_800ExtraBold: require('@expo-google-fonts/manrope/800ExtraBold/Manrope_800ExtraBold.ttf'),
};

/** Opening /qr directly (a deep link) still puts My cards beneath it, so closing has somewhere to go. */
export const unstable_settings = { anchor: '(tabs)' };

function RootNavigator({ onSignedOut }: { onSignedOut: () => void }) {
  const { status, mode, startupError, refresh } = useSession();
  const theme = useTheme();
  useEffect(() => {
    if (status === 'signedOut') onSignedOut();
  }, [status, onSignedOut]);

  if (status === 'loading') return <Splash error={startupError} onRetry={refresh} />;

  // Staff choose "Casier" on the sign-in page and get the scanner, not the customer tabs.
  const signedIn = status === 'signedIn';
  const staffMode = signedIn && mode === 'staff';
  const home = staffMode ? 'staff' : '(tabs)';
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.background } }}>
      <Stack.Protected guard={signedIn && !staffMode} redirectTo={signedIn ? 'staff' : '(auth)'}>
        <Stack.Screen name="(tabs)" />
        {/* A quick fade: the code must be readable at once, not after a slide. */}
        <Stack.Screen name="qr" options={{ presentation: 'fullScreenModal', animation: 'fade', animationDuration: 150 }} />
      </Stack.Protected>
      <Stack.Protected guard={staffMode} redirectTo={signedIn ? '(tabs)' : '(auth)'}>
        <Stack.Screen name="staff" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn} redirectTo={home}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [languageReady, setLanguageReady] = useState(false);
  const [queryClient] = useState(createQueryClient);
  const clearCache = useCallback(() => queryClient.clear(), [queryClient]);
  // A font that fails or is slow to load falls back to the system face rather than keeping the app closed.
  const fontsReady = useFontsReady(MANROPE);
  useEffect(() => {
    void initLanguage().finally(() => setLanguageReady(true));
  }, []);
  useEffect(() => {
    if (fontsReady) void SplashScreen.hideAsync().catch(() => undefined);
  }, [fontsReady]);

  if (!fontsReady) return null;

  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      {languageReady ? (
        <QueryClientProvider client={queryClient}>
          <SessionProvider>
            {/* The next person to sign in on this phone must not see the last one's cards. */}
            <RootNavigator onSignedOut={clearCache} />
          </SessionProvider>
        </QueryClientProvider>
      ) : (
        <Splash />
      )}
    </SafeAreaProvider>
  );
}
