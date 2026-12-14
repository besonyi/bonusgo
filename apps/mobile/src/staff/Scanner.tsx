import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, AppState, Linking, Pressable, StyleSheet, View } from 'react-native';
import { Button } from '@/theme/components/Button';
import { Icon } from '@/theme/components/Icon';
import { Notice } from '@/theme/components/Notice';
import { Text } from '@/theme/components/Text';
import { palettes, touchTarget } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

const BARCODES = { barcodeTypes: ['qr' as const] };
const GUIDE = 180;
const CORNER = 40;

/** Four corners that show where to hold the code. Decorative and static. */
function Guides() {
  const edge = { borderColor: palettes.dark.scanGuide, width: CORNER, height: CORNER, position: 'absolute' } as const;
  const w = 5;
  const r = 16;
  return (
    <View style={styles.guides} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={{ width: GUIDE, height: GUIDE }}>
        <View style={[edge, { top: 0, left: 0, borderTopWidth: w, borderLeftWidth: w, borderTopLeftRadius: r }]} />
        <View style={[edge, { top: 0, right: 0, borderTopWidth: w, borderRightWidth: w, borderTopRightRadius: r }]} />
        <View style={[edge, { bottom: 0, left: 0, borderBottomWidth: w, borderLeftWidth: w, borderBottomLeftRadius: r }]} />
        <View style={[edge, { bottom: 0, right: 0, borderBottomWidth: w, borderRightWidth: w, borderBottomRightRadius: r }]} />
      </View>
    </View>
  );
}

type Props = {
  /** The screen is in front and the app is in the foreground; otherwise the camera is released. */
  live: boolean;
  /** Codes are read and reported. False while a customer is shown: the preview stays, reading stops. */
  reading: boolean;
  /** A lookup is running for the code just read. */
  looking: boolean;
  onScanned: (text: string) => void;
};

/**
 * The camera area of the Scan tab. Asks for the camera in context, with the reason, the first time;
 * if the answer is no, says how to turn it on. Phone lookup below it works either way.
 */
export function Scanner({ live, reading, looking, onScanned }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { colors } = theme;
  const [permission, request, recheck] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [asking, setAsking] = useState(false);

  // Back from the system settings: the answer may have changed.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void recheck().catch(() => undefined);
    });
    return () => subscription.remove();
  }, [recheck]);

  const frame = [styles.frame, { borderRadius: theme.radius.xl + 4 }];

  if (!permission) return <View style={[frame, { backgroundColor: colors.hairline }]} />;

  if (!permission.granted) {
    const canAsk = permission.canAskAgain;
    return (
      <View style={[styles.explain, { gap: theme.spacing.lg }]}>
        {canAsk ? (
          <>
            <Text>{t('scan.permission.why')}</Text>
            <Button
              label={t('scan.permission.allow')}
              loading={asking}
              onPress={() => {
                setAsking(true);
                void request()
                  .catch(() => undefined)
                  .finally(() => setAsking(false));
              }}
            />
          </>
        ) : (
          <>
            <Notice tone="neutral" title={t('scan.permission.deniedTitle')} body={t('scan.permission.deniedBody')} />
            <Button label={t('scan.permission.openSettings')} onPress={() => void Linking.openSettings().catch(() => undefined)} />
          </>
        )}
      </View>
    );
  }

  const lit = torch && live;
  return (
    // Always dark: it frames a live picture, like the viewfinder of a camera.
    <View style={[frame, { backgroundColor: palettes.dark.background }]}>
      {live ? (
        <CameraView
          testID="scanner-camera"
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={lit}
          barcodeScannerSettings={BARCODES}
          // Leaving the handler out is how reading is paused; the picture keeps running for the next customer.
          onBarcodeScanned={reading ? (result) => onScanned(result.data) : undefined}
          accessibilityLabel={t('scan.camera.label')}
        />
      ) : null}
      {live && !looking ? <Guides /> : null}
      {looking ? (
        <View style={[styles.looking, { gap: theme.spacing.md, backgroundColor: palettes.dark.scrim }]} accessibilityLiveRegion="polite">
          <ActivityIndicator color={palettes.dark.text} size="large" />
          <Text variant="bodyStrong" style={{ color: palettes.dark.text }}>
            {t('scan.camera.looking')}
          </Text>
        </View>
      ) : live ? (
        <View style={[styles.hint, { padding: theme.spacing.md, backgroundColor: palettes.dark.scrim }]}>
          <Text variant="caption" style={[styles.center, { color: palettes.dark.text }]}>
            {t('scan.camera.hint')}
          </Text>
        </View>
      ) : null}
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={t(lit ? 'scan.camera.torchOff' : 'scan.camera.torchOn')}
        accessibilityState={{ checked: lit }}
        onPress={() => setTorch(!lit)}
        hitSlop={8}
        style={({ pressed }) => [
          styles.torch,
          {
            margin: theme.spacing.md,
            backgroundColor: lit ? palettes.dark.text : palettes.dark.scrim,
          },
          pressed && styles.pressed,
        ]}
      >
        <Icon name="torch" color={lit ? palettes.dark.background : palettes.dark.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, minHeight: 220, overflow: 'hidden' },
  explain: { flex: 1, justifyContent: 'center' },
  looking: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  hint: { position: 'absolute', right: 0, bottom: 0, left: 0 },
  guides: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  torch: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: touchTarget + 4,
    height: touchTarget + 4,
    borderRadius: (touchTarget + 4) / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { transform: [{ scale: 0.96 }] },
});
