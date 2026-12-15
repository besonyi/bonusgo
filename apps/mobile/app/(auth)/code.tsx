import type { VerifyCodeResponse } from '@bonusgo/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { api, ApiError } from '@/api/client';
import { useSession } from '@/auth/session';
import { errorMessage, i18n, type Locale } from '@/i18n';
import { Button } from '@/theme/components/Button';
import { Screen } from '@/theme/components/Screen';
import { Text } from '@/theme/components/Text';
import { TextField } from '@/theme/components/TextField';
import { useTheme } from '@/theme/useTheme';

const CODE_LENGTH = 6;
const RESEND_AFTER_SECONDS = 30;

function messageFor(error: unknown): string {
  return errorMessage(error instanceof ApiError ? error.code : 'generic');
}

/** Six dots that fill one by one as digits arrive; decoration for the field above it. */
function PunchRow({ filled }: { filled: number }) {
  const theme = useTheme();
  return (
    <View style={[styles.punches, { gap: theme.spacing.md }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {Array.from({ length: CODE_LENGTH }, (_, i) => (
        <View
          key={i}
          style={[
            styles.punch,
            i < filled
              ? { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }
              : { borderColor: theme.colors.border },
          ]}
        />
      ))}
    </View>
  );
}

export default function CodeScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { signIn } = useSession();
  const { phone = '', mode } = useLocalSearchParams<{ phone: string; mode?: string }>();

  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [failedOffline, setFailedOffline] = useState(false);
  const inFlight = useRef(false);

  const [resendAt, setResendAt] = useState(() => Date.now() + RESEND_AFTER_SECONDS * 1000);
  const [now, setNow] = useState(() => Date.now());
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const secondsLeft = Math.max(0, Math.ceil((resendAt - now) / 1000));

  useEffect(() => {
    if (secondsLeft === 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  async function verify(full: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setVerifying(true);
    setFailedOffline(false);
    setError(null);
    try {
      const { token } = await api<VerifyCodeResponse>('/auth/verify', {
        method: 'POST',
        body: { phone, code: full, client: 'app' },
      });
      // The app client always gets a token; without one there is no session to sign in with.
      if (!token) throw new ApiError('generic');
      // The session now loads the profile and the navigator moves on from this screen.
      await signIn(token, mode === 'staff' ? 'staff' : 'customer');
    } catch (e) {
      setError(messageFor(e));
      // A dropped connection says nothing about the code: keep it so it can be sent again.
      const offline = e instanceof ApiError && e.code === 'network';
      setFailedOffline(offline);
      if (!offline) setCode('');
      inFlight.current = false;
      setVerifying(false);
    }
  }

  function onChange(text: string) {
    if (inFlight.current) return;
    const digits = text.replace(/\D/g, '').slice(0, CODE_LENGTH);
    setCode(digits);
    setFailedOffline(false);
    if (error && digits.length > 0) setError(null);
    if (digits.length === CODE_LENGTH) void verify(digits);
  }

  async function resend() {
    setResending(true);
    setError(null);
    setResent(false);
    try {
      await api('/auth/request-code', { method: 'POST', body: { phone, locale: i18n.language as Locale } });
      setResent(true);
      setCode('');
      setResendAt(Date.now() + RESEND_AFTER_SECONDS * 1000);
      setNow(Date.now());
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setResending(false);
    }
  }

  return (
    <Screen>
      <Button variant="quiet" label={t('code.changeNumber')} onPress={() => router.back()} />

      <View style={[styles.body, { gap: theme.spacing.xl }]}>
        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="title" accessibilityRole="header">
            {t('code.title')}
          </Text>
          <Text color="textMuted">{t('code.subtitle', { phone })}</Text>
        </View>

        <View style={{ gap: theme.spacing.md }}>
          <TextField
            label={t('code.label')}
            value={code}
            onChangeText={onChange}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="sms-otp"
            maxLength={CODE_LENGTH}
            autoFocus
            large
            error={error}
            note={resent && !error ? t('code.resent') : null}
          />
          <View style={[styles.status, { gap: theme.spacing.md }]}>
            <PunchRow filled={code.length} />
            {verifying ? <ActivityIndicator color={theme.colors.primaryInk} accessibilityLabel={t('common.loading')} /> : null}
          </View>
        </View>

        {failedOffline && code.length === CODE_LENGTH ? (
          <Button label={t('common.retry')} onPress={() => void verify(code)} />
        ) : null}

        <Button
          variant="quiet"
          label={secondsLeft > 0 ? t('code.resendIn', { seconds: secondsLeft }) : t('code.resend')}
          disabled={secondsLeft > 0 || verifying}
          loading={resending}
          onPress={() => void resend()}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'center' },
  status: { flexDirection: 'row', alignItems: 'center', minHeight: 24 },
  punches: { flexDirection: 'row' },
  punch: { width: 14, height: 14, borderRadius: 7, borderWidth: 2 },
});
