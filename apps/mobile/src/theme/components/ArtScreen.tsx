import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { touchTarget } from '../tokens';
import { useTheme } from '../useTheme';
import { artGround, LoginArt, type ArtScene, type ArtVariant } from './LoginArt';

/** The bottom corners of the art. */
const ART_RADIUS = 32;

/**
 * The drawing's height under the controls drawn over the art: about 30% of a tall phone for sign-in
 * (20% below 700 pt, so 114 pt on 320×568) so the title and the field start high. The drawing is
 * scaled to fit this room whole.
 */
export function artHeight(scene: ArtScene, width: number, height: number): number {
  const share = scene === 'login' ? (height < 700 ? 0.2 : 0.3) : height < 700 ? 0.14 : 0.2;
  return Math.round(Math.min(width * 0.6, height * share));
}

type Props = {
  variant: ArtVariant;
  scene: ArtScene;
  /** Drawn over the art: the wordmark and language switch, a back button, the staff badge. */
  overlay?: ReactNode;
  children: ReactNode;
  /**
   * The field that must stay above the keyboard: when the keyboard opens, the page scrolls so it
   * (and the button under it) are in view, on a 320×568 phone too.
   */
  keepInView?: RefObject<ComponentRef<typeof View> | null>;
};

/**
 * The page of the sign-in steps: art under the status bar with rounded bottom corners, then the
 * content on the page ground. The whole page scrolls, so long Russian copy or a large font never clips.
 */
export function ArtScreen({ variant, scene, overlay, children, keepInView }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const content = useRef<ComponentRef<typeof View>>(null);
  // Where the controls over the art end: the drawing starts below them.
  const [overlayBottom, setOverlayBottom] = useState(insets.top + theme.spacing.md + touchTarget);

  useEffect(() => {
    if (!keepInView) return;
    const subscription = Keyboard.addListener('keyboardDidShow', () => {
      const target = keepInView.current;
      const within = content.current;
      if (!target || !within) return;
      target.measureLayout(within, (_x: number, y: number) => scroll.current?.scrollTo({ y: Math.max(0, y - theme.spacing.lg), animated: false }), () => undefined);
    });
    return () => subscription.remove();
  }, [keepInView, theme.spacing.lg]);

  return (
    <View style={[styles.fill, { backgroundColor: theme.colors.background }]}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroll} contentContainerStyle={styles.grow} keyboardShouldPersistTaps="handled">
          <View ref={content} style={styles.grow}>
            <View
              style={{
                paddingTop: insets.top + theme.spacing.md,
                paddingHorizontal: theme.spacing.xl,
                paddingBottom: artHeight(scene, width, height) + theme.spacing.sm,
                backgroundColor: artGround(variant),
                borderBottomLeftRadius: ART_RADIUS,
                borderBottomRightRadius: ART_RADIUS,
                overflow: 'hidden',
              }}
            >
              <LoginArt variant={variant} scene={scene} top={overlayBottom + theme.spacing.sm} />
              <View onLayout={(e) => setOverlayBottom(e.nativeEvent.layout.y + e.nativeEvent.layout.height)}>{overlay}</View>
            </View>
            <View
              style={[
                styles.grow,
                { padding: theme.spacing.xl, paddingTop: theme.spacing.xl + theme.spacing.xs, paddingBottom: theme.spacing.xl + insets.bottom, gap: theme.spacing.xl },
              ]}
            >
              {children}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
});
