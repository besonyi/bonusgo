import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, AppState, Linking, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Button } from '@/theme/components/Button';
import { Icon, type IconName } from '@/theme/components/Icon';
import { StatePage } from '@/theme/components/StatePage';
import { Text } from '@/theme/components/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { palettes } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

const BARCODES = { barcodeTypes: ['qr' as const] };
/** The picture is always dark, whatever the phone's scheme. */
const D = palettes.dark;
/** The guides' side: 220 pt, smaller on a short phone so the hint, a notice and the buttons still fit. */
const guideSize = (height: number) => Math.round(Math.min(220, height * 0.3));
const CORNER = 40;

/** Four corners that show where to hold the code; green while a code just read is looked up. Decorative and static. */
function Guides({ found, size }: { found: boolean; size: number }) {
  const edge = { borderColor: found ? palettes.dark.scanGuide : palettes.dark.text, width: CORNER, height: CORNER, position: 'absolute' } as const;
  const w = 5;
  const r = 16;
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={{ width: size, height: size }}>
        <View style={[edge, { top: 0, left: 0, borderTopWidth: w, borderLeftWidth: w, borderTopLeftRadius: r }]} />
        <View style={[edge, { top: 0, right: 0, borderTopWidth: w, borderRightWidth: w, borderTopRightRadius: r }]} />
        <View style={[edge, { bottom: 0, left: 0, borderBottomWidth: w, borderLeftWidth: w, borderBottomLeftRadius: r }]} />
        <View style={[edge, { bottom: 0, right: 0, borderBottomWidth: w, borderRightWidth: w, borderBottomRightRadius: r }]} />
      </View>
    </View>
  );
}

/** A dark button on the camera picture's bottom bar. */
function BarButton({ label, icon, onPress, disabled, lit, role, a11yLabel, checked }: {
  label: string;
  icon: IconName;
  onPress: () => void;
  disabled?: boolean;
  lit?: boolean;
  role?: 'button' | 'switch';
  a11yLabel?: string;
  checked?: boolean;
}) {
  const theme = useTheme();
  const ink = disabled ? D.textMuted : lit ? D.background : D.text;
  return (
    <Pressable
      accessibilityRole={role ?? 'button'}
      accessibilityLabel={a11yLabel ?? label}
      accessibilityState={role === 'switch' ? { checked: !!checked, disabled: !!disabled } : { disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.barButton,
        {
          gap: theme.spacing.sm,
          paddingHorizontal: theme.spacing.md,
          borderRadius: theme.radius.md,
          borderColor: D.border,
          backgroundColor: lit ? D.text : pressed ? D.hairline : D.surface,
        },
        pressed && styles.pressed,
      ]}
    >
      <Icon name={icon} color={ink} size={20} />
      <Text variant="bodyStrong" style={[styles.barLabel, { color: ink }]}>
        {label}
      </Text>
    </Pressable>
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
  /** A failure to show over the picture, above the buttons (a `Notice`). */
  notice?: ReactNode;
  /** Opens the member-code form; offered under the camera and in every camera state. */
  onEnterCode: () => void;
  enterCodeDisabled?: boolean;
};

/**
 * The camera area of staff mode, edge to edge under the staff header: corner guides and the hint on
 * the picture, a failure above the buttons, the torch and "Introdu codul" at the bottom in thumb reach.
 * Asks for the camera in context, with the reason, the first time; if the answer is no, says how to
 * turn it on. Typing the member code works either way.
 */
export function Scanner({ live, reading, looking, onScanned, notice, onEnterCode, enterCodeDisabled = false }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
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

  const codeButton = <Button variant="secondary" label={t('scan.code.open')} disabled={enterCodeDisabled} onPress={onEnterCode} />;
  const page = { padding: theme.spacing.xl, paddingBottom: theme.spacing.xl + insets.bottom };

  if (!permission) return <View style={[styles.fill, { backgroundColor: D.background }]} />;

  if (!permission.granted) {
    const canAsk = permission.canAskAgain;
    return (
      <View style={[styles.fill, page]}>
        {canAsk ? (
          <StatePage
            icon="camera"
            body={t('scan.permission.why')}
            actions={
              <>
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
                {notice}
                {codeButton}
              </>
            }
          />
        ) : (
          <StatePage
            icon="cameraOff"
            title={t('scan.permission.deniedTitle')}
            body={t('scan.permission.deniedBody')}
            actions={
              <>
                <Button label={t('scan.permission.openSettings')} onPress={() => void Linking.openSettings().catch(() => undefined)} />
                {notice}
                {codeButton}
              </>
            }
          />
        )}
      </View>
    );
  }

  const lit = torch && live;
  return (
    // Always dark: it frames a live picture, like the viewfinder of a camera.
    <View style={[styles.fill, styles.viewfinder, { backgroundColor: D.background }]}>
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
      <View style={[styles.aim, { gap: theme.spacing.xl, padding: theme.spacing.xl }]} pointerEvents="box-none">
        {live ? <Guides found={looking} size={guideSize(height)} /> : null}
        {looking ? (
          <View style={[styles.row, { gap: theme.spacing.md }]} accessibilityLiveRegion="polite">
            <ActivityIndicator color={D.text} />
            <Text variant="bodyStrong" style={{ color: D.text }}>
              {t('scan.camera.looking')}
            </Text>
          </View>
        ) : live ? (
          <Text variant="bodyStrong" style={[styles.center, { color: D.text }]}>
            {t('scan.camera.hint')}
          </Text>
        ) : null}
      </View>
      <View style={{ gap: theme.spacing.md, paddingHorizontal: theme.spacing.xl, paddingBottom: theme.spacing.xl + insets.bottom }}>
        {notice}
        <View style={[styles.bar, { gap: theme.spacing.md }]}>
          <BarButton
            role="switch"
            icon="torch"
            label={t('scan.camera.torch')}
            a11yLabel={t(lit ? 'scan.camera.torchOff' : 'scan.camera.torchOn')}
            checked={lit}
            lit={lit}
            onPress={() => setTorch(!lit)}
          />
          <BarButton icon="keypad" label={t('scan.code.open')} disabled={enterCodeDisabled} onPress={onEnterCode} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flexGrow: 1 },
  viewfinder: { minHeight: 320, overflow: 'hidden' },
  aim: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { textAlign: 'center' },
  bar: { flexDirection: 'row' },
  barButton: { flex: 1, flexBasis: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 52, paddingVertical: 8, borderWidth: 1 },
  barLabel: { flexShrink: 1, textAlign: 'center' },
  pressed: { transform: [{ scale: 0.97 }] },
});
