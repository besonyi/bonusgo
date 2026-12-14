import { router } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/auth/session';
import { useFullBrightness } from '@/qr/useFullBrightness';
import { Button } from '@/theme/components/Button';
import { QrCode } from '@/theme/components/QrCode';
import { Text } from '@/theme/components/Text';
import { SchemeOverride, useTheme } from '@/theme/useTheme';

const QR_MAX = 360;

/** The code large, on white, at full brightness and with the screen kept on, for the person at the till. */
function FullQr() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { me } = useSession();
  const { width, height } = useWindowDimensions();
  useKeepAwake();
  useFullBrightness();
  const size = Math.min(QR_MAX, width - 2 * theme.spacing.xl, height * 0.6);

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: theme.colors.surface }]}>
      <StatusBar style="dark" />
      <View style={[styles.top, { paddingHorizontal: theme.spacing.xl, paddingTop: theme.spacing.sm }]}>
        <Button variant="quiet" label={t('qr.close')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </View>
      <View style={[styles.body, { gap: theme.spacing.xl, padding: theme.spacing.xl }]}>
        {me ? <QrCode testID="full-qr" value={me.user.qr} size={size} accessibilityLabel={t('cards.qrLabel')} /> : null}
        <View style={[styles.caption, { gap: theme.spacing.xs }]}>
          {me?.user.firstName ? (
            <Text variant="title" style={styles.centerText}>
              {me.user.firstName}
            </Text>
          ) : null}
          <Text color="textMuted" style={styles.centerText}>
            {t('qr.hint')}
          </Text>
        </View>
      </View>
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
  body: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  caption: { alignItems: 'center', alignSelf: 'stretch' },
  centerText: { textAlign: 'center' },
});
