import type { VerifyCodeResponse } from '@bonusgo/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { api, ApiError } from '@/api/client';
import { useSession } from '@/auth/session';
import { errorMessage, i18n, type Locale } from '@/i18n';
import { ArtScreen } from '@/theme/components/ArtScreen';
import { Button } from '@/theme/components/Button';
import { Icon } from '@/theme/components/Icon';
import { ModeBadge } from '@/theme/components/LoginArt';
import { Text } from '@/theme/components/Text';
import { palettes, touchTarget } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

const CODE_LENGTH = 6;
const RESEND_AFTER_SECONDS = 30;

function messageFor(error: unknown): string {
  return errorMessage(error instanceof ApiError ? error.code : 'generic');
}

/** 26 pt digits at most 1.3x: six boxes of about 40 pt fit a 320 pt screen. */
const CODE_MAX_FONT_SCALE = 1.3;

type BoxesProps = {
  code: string;
  error: boolean;
  label: string;
  onChangeText: (text: string) => void;
};

/**
 * Six boxes, one per digit, over one real field: the field takes the typing, the paste and the SMS
 * autofill, and is what a screen reader reads ("Codul din 6 cifre", then the digits). The boxes are
 * its picture: the next box has the green edge while typing, all six turn red on a wrong code.
 */
function CodeBoxes({ code, error, label, onChangeText }: BoxesProps) {
  const theme = useTheme();
  const { colors } = theme;
  const [focused, setFocused] = useState(false);
  const next = Math.min(code.length, CODE_LENGTH - 1);
  return (
    <View style={styles.boxesWrap}>
      <View style={[styles.boxes, { gap: theme.spacing.sm }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {Array.from({ length: CODE_LENGTH }, (_, i) => {
          const active = focused && !error && i === next;
          return (
            <View
              key={i}
              style={[
                styles.box,
                {
                  borderRadius: theme.radius.md,
                  backgroundColor: colors.surface,
                  borderColor: error ? colors.danger : active ? colors.primaryInk : colors.border,
                  borderWidth: error || active ? 2 : 1.5,
                },
              ]}
            >
              <Text maxFontSizeMultiplier={CODE_MAX_FONT_SCALE} style={[theme.typography.hero, styles.digit]}>
                {code[i] ?? ''}
              </Text>
            </View>
          );
        })}
      </View>
      <TextInput
        accessibilityLabel={label}
        value={code}
        onChangeText={onChangeText}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={CODE_LENGTH}
        maxFontSizeMultiplier={CODE_MAX_FONT_SCALE}
        autoFocus
        caretHidden
        selectionColor="transparent"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[StyleSheet.absoluteFill, styles.hiddenInput]}
      />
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
  const boxes = useRef<ComponentRef<typeof View>>(null);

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

  const staff = mode === 'staff';
  return (
    <ArtScreen
      variant={staff ? 'staff' : 'customer'}
      scene="code"
      keepInView={boxes}
      overlay={
        <View style={[styles.overlay, { gap: theme.spacing.md }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
            onPress={() => router.back()}
            style={({ pressed }) => [styles.back, { backgroundColor: theme.colors.artControl }, pressed && styles.pressed]}
          >
            <Icon name="chevronLeft" color={palettes.light.onPrimary} size={22} />
          </Pressable>
          {staff ? <ModeBadge label={t('staff.mode')} /> : null}
        </View>
      }
    >
      <View style={{ gap: theme.spacing.sm }}>
        <Text variant="title" accessibilityRole="header">
          {t('code.title')}
        </Text>
        <Text color="textMuted">{t('code.subtitle', { phone })}</Text>
      </View>

      <View ref={boxes} style={{ gap: theme.spacing.md }}>
        <CodeBoxes code={code} error={!!error} label={t('code.label')} onChangeText={onChange} />
        {error ? (
          <View style={[styles.errorRow, { gap: theme.spacing.sm }]}>
            <Icon name="alert" color={theme.colors.danger} size={18} />
            <Text variant="label" color="danger" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.shrink}>
              {error}
            </Text>
          </View>
        ) : null}
        {resent && !error ? (
          <Text variant="caption" color="textMuted">
            {t('code.resent')}
          </Text>
        ) : null}
        <View style={[styles.status, { gap: theme.spacing.md }]}>
          <Button
            variant="quiet"
            icon={secondsLeft > 0 ? undefined : 'refresh'}
            label={secondsLeft > 0 ? t('code.resendIn', { seconds: secondsLeft }) : t('code.resend')}
            disabled={secondsLeft > 0 || verifying}
            loading={resending}
            onPress={() => void resend()}
          />
          {verifying ? <ActivityIndicator color={theme.colors.primaryInk} accessibilityLabel={t('common.loading')} /> : null}
        </View>
      </View>

      <View style={[styles.footer, { gap: theme.spacing.md }]}>
        {failedOffline && code.length === CODE_LENGTH ? (
          <Button label={t('common.retry')} onPress={() => void verify(code)} />
        ) : null}
        <Button variant="quiet" label={t('code.changeNumber')} onPress={() => router.back()} />
      </View>
    </ArtScreen>
  );
}

const styles = StyleSheet.create({
  overlay: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  back: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, alignItems: 'center', justifyContent: 'center' },
  pressed: { transform: [{ scale: 0.97 }] },
  boxesWrap: { position: 'relative' },
  boxes: { flexDirection: 'row' },
  box: { flex: 1, flexBasis: 0, minHeight: 60, maxWidth: 64, alignItems: 'center', justifyContent: 'center' },
  digit: { fontSize: 26, lineHeight: 32 },
  // Nearly invisible rather than invisible: a screen reader skips a view with no opacity at all.
  hiddenInput: { color: 'transparent', backgroundColor: 'transparent', borderWidth: 0, opacity: 0.02 },
  errorRow: { flexDirection: 'row', alignItems: 'flex-start' },
  shrink: { flexShrink: 1 },
  status: { flexDirection: 'row', alignItems: 'center', minHeight: 24 },
  footer: { flexGrow: 1, justifyContent: 'flex-end' },
});
