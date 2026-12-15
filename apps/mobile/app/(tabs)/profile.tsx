import type { QrRegenerateResponse } from '@bonusgo/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Linking, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { api, ApiError } from '@/api/client';
import { useSession } from '@/auth/session';
import { errorMessage, setLanguage, type Locale } from '@/i18n';
import { termsUrl } from '@/legal';
import { Button } from '@/theme/components/Button';
import { Icon } from '@/theme/components/Icon';
import { Screen } from '@/theme/components/Screen';
import { SettingsGroup } from '@/theme/components/SettingsGroup';
import { Text } from '@/theme/components/Text';
import { touchTarget } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

type QrStatus = { tone: 'textMuted' | 'danger'; message: string } | null;

const LOCALES: Locale[] = ['ro', 'ru', 'en'];

/** Ask before a step that can't be taken back; `onConfirm` runs only on the destructive button. */
function confirm(title: string, body: string, action: string, cancel: string, onConfirm: () => void) {
  Alert.alert(title, body, [
    { text: cancel, style: 'cancel' },
    { text: action, style: 'destructive', onPress: onConfirm },
  ]);
}

/** The first letter of the name, for the round tile on the identity card. */
const initialOf = (name: string | null) => (Array.from((name ?? '').trim())[0] ?? '?').toLocaleUpperCase();

/** The green identity card: initial, name and phone. The rings are decoration. */
function IdentityCard({ name, phone }: { name: string; phone: string }) {
  const theme = useTheme();
  const { colors } = theme;
  return (
    <View
      accessible
      accessibilityLabel={`${name}, ${phone}`}
      style={[styles.identity, { gap: theme.spacing.lg, padding: theme.spacing.xl, borderRadius: theme.radius.xl, backgroundColor: colors.primary }]}
    >
      <View style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 340 110" preserveAspectRatio="xMaxYMid slice">
          {[28, 52, 76, 100, 124].map((r) => (
            <Circle key={r} cx={282} cy={78} r={r} stroke={colors.onPrimary} strokeOpacity={0.12} strokeWidth={1.2} fill="none" />
          ))}
        </Svg>
      </View>
      <View style={[styles.initial, { backgroundColor: colors.onPrimary }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Text variant="heading" maxFontSizeMultiplier={1.3} style={{ color: colors.primary }}>
          {initialOf(name)}
        </Text>
      </View>
      <View style={styles.shrink}>
        <Text variant="heading" color="onPrimary">
          {name}
        </Text>
        <Text variant="label" color="onPrimaryMuted" style={styles.tabular}>
          {phone}
        </Text>
      </View>
    </View>
  );
}

/** The three languages as radio rows on a sheet at the bottom; one tap picks and closes. No motion. */
function LanguageSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.sheetRoot}>
        <Pressable accessibilityLabel={t('common.cancel')} accessibilityRole="button" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} />
        <View
          style={[
            {
              gap: theme.spacing.md,
              padding: theme.spacing.xl,
              paddingBottom: theme.spacing.xl + insets.bottom,
              borderTopLeftRadius: theme.radius.xl,
              borderTopRightRadius: theme.radius.xl,
              backgroundColor: colors.background,
            },
          ]}
        >
          <Text variant="heading" accessibilityRole="header">
            {t('language.label')}
          </Text>
          <View accessibilityRole="radiogroup" accessibilityLabel={t('language.label')} style={[styles.group, { borderRadius: theme.radius.lg, backgroundColor: colors.surface }]}>
            {LOCALES.map((locale, i) => {
              const selected = i18n.language === locale;
              return (
                <Pressable
                  key={locale}
                  accessibilityRole="radio"
                  accessibilityLabel={t(`language.${locale}Name`)}
                  accessibilityState={{ checked: selected }}
                  onPress={() => {
                    onClose();
                    if (!selected) void setLanguage(locale).catch(() => undefined);
                  }}
                  style={({ pressed }) => [
                    styles.option,
                    {
                      gap: theme.spacing.md,
                      paddingHorizontal: theme.spacing.lg,
                      backgroundColor: pressed ? colors.primarySoft : 'transparent',
                      borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth * 2,
                      borderTopColor: colors.hairline,
                    },
                  ]}
                >
                  <Text variant="bodyStrong" style={styles.shrink}>
                    {t(`language.${locale}Name`)}
                  </Text>
                  {selected ? <Icon name="check" color={colors.primaryInk} size={22} /> : null}
                </Pressable>
              );
            })}
          </View>
          <Button variant="secondary" label={t('common.cancel')} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

export default function ProfileScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { me, refresh, setQr, signOut } = useSession();
  const [regenerating, setRegenerating] = useState(false);
  const [qrStatus, setQrStatus] = useState<QrStatus>(null);
  const [leaving, setLeaving] = useState(false);
  const [choosingLanguage, setChoosingLanguage] = useState(false);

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
  const terms = termsUrl();
  const languageName = t(`language.${i18n.language as Locale}Name`);

  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        {t('profile.title')}
      </Text>

      <View style={{ gap: theme.spacing.lg }}>
        <IdentityCard name={firstName ?? t('profile.title')} phone={phone} />

        <SettingsGroup
          rows={[
            { icon: 'globe', label: t('language.label'), value: languageName, onPress: () => setChoosingLanguage(true) },
            ...(terms
              ? [{ icon: 'document' as const, label: t('profile.terms'), onPress: () => void Linking.openURL(terms).catch(() => undefined) }]
              : []),
          ]}
        />

        <View style={{ gap: theme.spacing.sm }}>
          <SettingsGroup
            rows={[
              {
                icon: 'qr',
                label: t('profile.newQr'),
                busy: regenerating,
                onPress: () =>
                  confirm(t('profile.newQrConfirmTitle'), t('profile.newQrConfirmBody'), t('profile.newQrConfirm'), t('common.cancel'), () =>
                    void regenerate(),
                  ),
              },
            ]}
          />
          <Text variant="caption" color="textMuted" style={{ paddingHorizontal: theme.spacing.xs }}>
            {t('profile.newQrHint')}
          </Text>
          {qrStatus ? (
            <Text
              variant="caption"
              color={qrStatus.tone}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={{ paddingHorizontal: theme.spacing.xs }}
            >
              {qrStatus.message}
            </Text>
          ) : null}
        </View>

        <Button
          variant="danger"
          icon="logout"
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

      <LanguageSheet visible={choosingLanguage} onClose={() => setChoosingLanguage(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', overflow: 'hidden', minHeight: 104 },
  initial: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  shrink: { flexShrink: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  group: { overflow: 'hidden' },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: touchTarget + 12 },
});
