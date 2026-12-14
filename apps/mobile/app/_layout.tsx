import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider, useSession } from '@/auth/session';
import { Splash } from '@/auth/Splash';
import { initLanguage } from '@/i18n';
import { useTheme } from '@/theme/useTheme';

function RootNavigator() {
  const { status, startupError, refresh } = useSession();
  const theme = useTheme();
  if (status === 'loading') return <Splash error={startupError} onRetry={refresh} />;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.background } }}>
      <Stack.Protected guard={status === 'signedIn'} redirectTo="(auth)">
        <Stack.Screen name="(tabs)" />
      </Stack.Protected>
      <Stack.Protected guard={status !== 'signedIn'} redirectTo="(tabs)">
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [languageReady, setLanguageReady] = useState(false);
  useEffect(() => {
    void initLanguage().finally(() => setLanguageReady(true));
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      {languageReady ? (
        <SessionProvider>
          <RootNavigator />
        </SessionProvider>
      ) : (
        <Splash />
      )}
    </SafeAreaProvider>
  );
}
