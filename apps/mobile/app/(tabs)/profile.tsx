import type { QrRegenerateResponse } from '@bonusgo/shared';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, View } from 'react-native';
import { api, ApiError } from '@/api/client';
import { useSession } from '@/auth/session';
import { errorMessage } from '@/i18n';
import { LanguageSwitch } from '@/i18n/LanguageSwitch';
import { Button } from '@/theme/components/Button';
import { Screen } from '@/theme/components/Screen';
import { Text } from '@/theme/components/Text';
import { useTheme } from '@/theme/useTheme';

type QrStatus = { tone: 'textMuted' | 'danger'; message: string } | null;

/** A white card with a small heading. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.spacing.sm, padding: theme.spacing.lg, borderRadius: theme.radius.lg, backgroundColor: theme.colors.surface }}>
      <Text variant="label" accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** Ask before a step that can't be taken back; `onConfirm` runs only on the destructive button. */
function confirm(title: string, body: string, action: string, cancel: string, onConfirm: () => void) {
  Alert.alert(title, body, [
    { text: cancel, style: 'cancel' },
    { text: action, style: 'destructive', onPress: onConfirm },
  ]);
}

export default function ProfileScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { me, refresh, setQr, signOut } = useSession();
  const [regenerating, setRegenerating] = useState(false);
  const [qrStatus, setQrStatus] = useState<QrStatus>(null);
  const [leaving, setLeaving] = useState(false);

  async function regenerate() {
    setRegenerating(true);
    setQrStatus(null);
    try {
      const { qr, memberCode } = await api<QrRegenerateResponse>('/me/qr/regenerate', { method: 'POST' });
      setQr(qr, memberCode); // My cards and the full-screen code switch now; the old code and member code no longer work
      setQrStatus({ tone: 'textMuted', message: t('profile.newQrDone') });
      void refresh().catch(() => undefined); // keep the rest of the profile current; the code is already right
    } catch (e) {
      // The server may have made the new code and only the answer was lost: reload to pick it up.
      await refresh().catch(() => undefined);
      const code = e instanceof ApiError ? e.code : 'generic';
      setQrStatus({ tone: 'danger', message: code === 'network' ? t('profile.newQrMaybeChanged') : errorMessage(code) });
    }
    setRegenerating(false);
  }

  if (!me) return null;
  const { firstName, phone } = me.user;

  return (
    <Screen>
      <View style={{ gap: theme.spacing.xs }}>
        <Text variant="title" accessibilityRole="header">
          {firstName ?? t('profile.title')}
        </Text>
        <Text color="textMuted" style={{ fontVariant: ['tabular-nums'] }}>
          {phone}
        </Text>
      </View>

      <Section title={t('profile.language')}>
        <LanguageSwitch />
      </Section>

      <Section title={t('profile.qrTitle')}>
        <Text variant="caption" color="textMuted">
          {t('profile.newQrHint')}
        </Text>
        <Button
          variant="quiet"
          label={t('profile.newQr')}
          loading={regenerating}
          onPress={() =>
            confirm(t('profile.newQrConfirmTitle'), t('profile.newQrConfirmBody'), t('profile.newQrConfirm'), t('common.cancel'), () =>
              void regenerate(),
            )
          }
        />
        {qrStatus ? (
          <Text variant="caption" color={qrStatus.tone} accessibilityRole="alert" accessibilityLiveRegion="polite">
            {qrStatus.message}
          </Text>
        ) : null}
      </Section>

      <View>
        <Button
          variant="quiet"
          label={t('profile.logout')}
          loading={leaving}
          onPress={() =>
            confirm(t('profile.logoutConfirmTitle'), t('profile.logoutConfirmBody'), t('profile.logoutConfirm'), t('common.cancel'), () => {
              setLeaving(true);
              void signOut();
            })
          }
        />
      </View>
    </Screen>
  );
}
