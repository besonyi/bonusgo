import { Stack } from 'expo-router';
import { useSession } from '@/auth/session';
import { useTheme } from '@/theme/useTheme';

/** A signed-out visitor starts at the phone screen. */
export const unstable_settings = { anchor: 'phone' };

export default function AuthLayout() {
  const { status } = useSession();
  const theme = useTheme();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.background } }}>
      <Stack.Protected guard={status === 'signedOut'} redirectTo="name">
        <Stack.Screen name="phone" />
        <Stack.Screen name="code" />
      </Stack.Protected>
      <Stack.Protected guard={status === 'needsName'} redirectTo="phone">
        <Stack.Screen name="name" />
      </Stack.Protected>
    </Stack>
  );
}
