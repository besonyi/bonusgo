import { formatMemberCode } from '@bonusgo/shared';
import { router } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/auth/session';
import { fullQrSize, QR_SIDE } from '@/qr/fullQrSize';
import { spokenDigits } from '@/qr/spokenDigits';
import { useOffline } from '@/qr/useOffline';
import { useFullBrightness } from '@/qr/useFullBrightness';
import { Icon } from '@/theme/components/Icon';
import { QrCode } from '@/theme/components/QrCode';
import { Text } from '@/theme/components/Text';
import { SchemeOverride, useTheme } from '@/theme/useTheme';

/** Screen padding and card padding share the room the old screen left beside the code. */
const SCREEN_PADDING = 12;
const CARD_PADDING = QR_SIDE - SCREEN_PADDING;

/**
 * The code large, on a white card on the green, at full brightness and with the screen kept on,
 * for the person at the till. Pinned to the light scheme: the code is near-black on white in dark mode too.
 */
function FullQr() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { colors } = theme;
  const { me } = useSession();
  const { width, height } = useWindowDimensions();
  useKeepAwake();
  useFullBrightness();
  const size = fullQrSize(width, height);
  // The code is kept on the phone and works without internet; say so rather than leave them wondering.
  const offline = useOffline();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.primary }]}>
      <StatusBar style="light" />
      <View style={[styles.top, { paddingHorizontal: theme.spacing.xl, paddingTop: theme.spacing.sm }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('qr.close')}
          onPress={close}
          hitSlop={4}
          style={({ pressed }) => [
            styles.close,
            { paddingHorizontal: theme.spacing.lg, borderRadius: theme.radius.pill, backgroundColor: pressed ? colors.inverse : colors.primaryPressed },
            pressed && styles.pressed,
          ]}
        >
          <Text variant="label" color="onPrimary">
            {t('qr.close')}
          </Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={[styles.body, { gap: theme.spacing.xl, paddingVertical: theme.spacing.xl, paddingHorizontal: SCREEN_PADDING }]}>
        {offline ? (
          <View
            style={[
              styles.offline,
              { gap: theme.spacing.sm, paddingHorizontal: theme.spacing.lg, borderRadius: theme.radius.pill, backgroundColor: colors.primaryPressed, borderColor: colors.onPrimaryMuted },
            ]}
          >
            <Icon name="wifiOff" color={colors.onPrimary} size={18} />
            <Text variant="label" color="onPrimary">
              {t('qr.offline')}
            </Text>
          </View>
        ) : null}
        <View style={[styles.card, { gap: theme.spacing.md, padding: CARD_PADDING, borderRadius: theme.radius.xl + 4, backgroundColor: colors.surface }]}>
          {me ? <QrCode testID="full-qr" value={me.user.qr} size={size} accessibilityLabel={t('cards.qrLabel')} /> : null}
          {me?.user.memberCode ? (
            // The fallback when the code will not scan: said aloud, typed by staff.
            <View accessible accessibilityLabel={`${t('qr.sayCode')}: ${spokenDigits(me.user.memberCode)}`} style={styles.code}>
              <Text variant="label" color="textMuted" style={[styles.centerText, styles.sayCode]}>
                {t('qr.sayCode')}
              </Text>
              <Text variant="code" maxFontSizeMultiplier={1.3} style={[styles.centerText, styles.codeDigits]}>
                {formatMemberCode(me.user.memberCode)}
              </Text>
            </View>
          ) : null}
          {me?.user.firstName ? (
            <Text variant="heading" style={styles.centerText}>
              {me.user.firstName}
            </Text>
          ) : null}
        </View>
        <Text color={offline ? 'onPrimary' : 'onPrimaryMuted'} variant={offline ? 'bodyStrong' : 'body'} style={styles.centerText}>
          {offline ? t('qr.offlineHint') : t('qr.hint')}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function QrScreen() {
  return (
    <SchemeOverride value="light">
      <FullQr />
    </SchemeOverride>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { flexDirection: 'row', justifyContent: 'flex-end' },
  close: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  body: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  card: { alignItems: 'center', alignSelf: 'stretch' },
  centerText: { textAlign: 'center' },
  offline: { flexDirection: 'row', alignItems: 'center', minHeight: 36, borderWidth: 1 },
  code: { alignItems: 'center', gap: 2 },
  sayCode: { fontSize: 12, lineHeight: 16, letterSpacing: 1.2 },
  /** The trailing letter space of the last digit would push the code off centre. */
  codeDigits: { fontSize: 34, lineHeight: 42, letterSpacing: 6, marginRight: -6 },
  pressed: { transform: [{ scale: 0.97 }] },
});
