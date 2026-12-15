import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { touchTarget } from '../tokens';
import { useTheme } from '../useTheme';
import { Text } from './Text';

type Props = {
  label: string;
  onPress: () => void;
  /**
   * primary: the one main action of a screen. secondary: a full-width outlined action beside it
   * (the next best thing to do). quiet: a text action (resend, change number, undo).
   */
  variant?: 'primary' | 'secondary' | 'quiet';
  /**
   * hero: the till's stamp button, the largest control on its screen. Always the same height; a
   * short label ("+1") is set very large, a longer one ("Confirm +3") in heading size so it stays on one line.
   */
  size?: 'default' | 'hero';
  disabled?: boolean;
  loading?: boolean;
  accessibilityHint?: string;
  testID?: string;
};

/** A hero label is already large; past this it would push the other actions off a small screen. */
const HERO_MAX_FONT_SCALE = 1.4;
const HERO_SHORT_LABEL = 3;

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
  disabled = false,
  loading = false,
  accessibilityHint,
  testID,
}: Props) {
  const theme = useTheme();
  const { colors } = theme;
  const inactive = disabled || loading;
  const quiet = variant === 'quiet';
  const primary = variant === 'primary';
  const hero = size === 'hero';
  const ink = primary ? (disabled ? 'onDisabled' : 'onPrimary') : disabled ? (quiet ? 'textMuted' : 'onDisabled') : 'primary';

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
              backgroundColor: pressed ? colors.primarySoft : 'transparent',
              borderRadius: theme.radius.sm,
              paddingHorizontal: theme.spacing.sm,
              // Optically align the text, not the press area, with the content edge.
              marginLeft: -theme.spacing.sm,
              alignSelf: 'flex-start',
            }
          : {
              borderRadius: theme.radius.md,
              paddingHorizontal: theme.spacing.xl,
              minHeight: hero ? 88 : 52,
            },
        primary && { backgroundColor: disabled ? colors.disabled : pressed ? colors.primaryPressed : colors.primary },
        variant === 'secondary' && {
          borderWidth: 1.5,
          borderColor: disabled ? colors.disabled : colors.primary,
          backgroundColor: pressed ? colors.primarySoft : 'transparent',
        },
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.row, { gap: hero ? theme.spacing.md : theme.spacing.sm }]}>
        {loading ? <ActivityIndicator color={colors[ink]} accessibilityElementsHidden /> : null}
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
