import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { touchTarget, type Colors } from '../tokens';
import { useTheme } from '../useTheme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type Variant = 'primary' | 'secondary' | 'quiet' | 'inverse' | 'danger';

type Props = {
  label: string;
  onPress: () => void;
  /**
   * primary: the one main action of a screen, in green. inverse: the dark action that sits beside
   * the green ("show code", "scan next"). secondary: a white button with a hairline (the next best
   * thing to do). quiet: a text action (resend, change number, undo). danger: white with a red edge
   * and red text, for leaving (sign out); it asks before it acts.
   */
  variant?: Variant;
  /**
   * hero: the till's stamp button, the largest control on its screen. Always the same height; a
   * short label ("+1") is set very large, a longer one ("Confirm +3") in heading size so it stays on one line.
   */
  size?: 'default' | 'hero';
  /** A glyph before the label; decorative, the label names the action. */
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  accessibilityHint?: string;
  testID?: string;
};

/** A hero label is already large; past this it would push the other actions off a small screen. */
const HERO_MAX_FONT_SCALE = 1.4;
const HERO_SHORT_LABEL = 3;

const FILL: Record<Variant, { rest: keyof Colors | null; pressed: keyof Colors; ink: keyof Colors }> = {
  primary: { rest: 'primary', pressed: 'primaryPressed', ink: 'onPrimary' },
  inverse: { rest: 'inverse', pressed: 'inversePressed', ink: 'onInverse' },
  secondary: { rest: 'surface', pressed: 'hairline', ink: 'text' },
  quiet: { rest: null, pressed: 'primarySoft', ink: 'primaryInk' },
  danger: { rest: 'surface', pressed: 'hairline', ink: 'danger' },
};

/**
 * Press feedback is immediate (no animation): the fill darkens and the button settles to 97%
 * so it feels pressed under the thumb. Loading keeps the label and width, adds a spinner, and
 * ignores presses so an action can't be sent twice.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'default',
  icon,
  disabled = false,
  loading = false,
  accessibilityHint,
  testID,
}: Props) {
  const theme = useTheme();
  const { colors } = theme;
  const inactive = disabled || loading;
  const quiet = variant === 'quiet';
  const hero = size === 'hero';
  const fill = FILL[variant];
  const ink: keyof Colors = disabled ? (quiet ? 'textMuted' : 'onDisabled') : fill.ink;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      hitSlop={quiet ? 4 : undefined}
      pressRetentionOffset={12}
      style={({ pressed }) => [
        styles.base,
        quiet
          ? {
              borderRadius: theme.radius.sm,
              paddingHorizontal: theme.spacing.sm,
              // Optically align the text, not the press area, with the content edge.
              marginLeft: -theme.spacing.sm,
              alignSelf: 'flex-start',
            }
          : {
              borderRadius: hero ? theme.radius.lg : theme.radius.md,
              paddingHorizontal: theme.spacing.xl,
              minHeight: hero ? 80 : 52,
            },
        {
          backgroundColor: disabled && !quiet ? colors.disabled : pressed ? colors[fill.pressed] : fill.rest ? colors[fill.rest] : 'transparent',
        },
        variant === 'secondary' && { borderWidth: 1, borderColor: colors.hairline },
        variant === 'danger' && { borderWidth: 1.5, borderColor: colors.danger },
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.row, { gap: hero ? theme.spacing.md : theme.spacing.sm }]}>
        {loading ? <ActivityIndicator color={colors[ink]} accessibilityElementsHidden /> : null}
        {icon && !loading ? <Icon name={icon} color={colors[ink]} size={20} /> : null}
        <Text
          variant={hero ? (label.length <= HERO_SHORT_LABEL ? 'hero' : 'heading') : quiet ? 'label' : 'bodyStrong'}
          color={ink}
          maxFontSizeMultiplier={hero ? HERO_MAX_FONT_SCALE : undefined}
          style={quiet ? undefined : styles.centered}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: touchTarget, minWidth: touchTarget, justifyContent: 'center', paddingVertical: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexShrink: 1 },
  centered: { textAlign: 'center', flexShrink: 1 },
  pressed: { transform: [{ scale: 0.97 }] },
});
