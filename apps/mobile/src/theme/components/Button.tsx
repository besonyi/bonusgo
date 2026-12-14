import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { touchTarget } from '../tokens';
import { useTheme } from '../useTheme';
import { Text } from './Text';

type Props = {
  label: string;
  onPress: () => void;
  /** primary: the one main action of a screen. quiet: a secondary text action (resend, change number). */
  variant?: 'primary' | 'quiet';
  disabled?: boolean;
  loading?: boolean;
};

/**
 * Press feedback is immediate (no animation): the fill darkens and the button settles to 97%
 * so it feels pressed under the thumb. Loading keeps the label and width, adds a spinner, and
 * ignores presses so an action can't be sent twice.
 */
export function Button({ label, onPress, variant = 'primary', disabled = false, loading = false }: Props) {
  const theme = useTheme();
  const { colors } = theme;
  const inactive = disabled || loading;
  const primary = variant === 'primary';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      hitSlop={primary ? undefined : 4}
      style={({ pressed }) => [
        styles.base,
        primary
          ? {
              backgroundColor: disabled ? colors.disabled : pressed ? colors.primaryPressed : colors.primary,
              borderRadius: theme.radius.md,
              paddingHorizontal: theme.spacing.xl,
              minHeight: 52,
            }
          : {
              backgroundColor: pressed ? colors.primarySoft : 'transparent',
              borderRadius: theme.radius.sm,
              paddingHorizontal: theme.spacing.sm,
              // Optically align the text, not the press area, with the content edge.
              marginLeft: -theme.spacing.sm,
              alignSelf: 'flex-start',
            },
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.row, { gap: theme.spacing.sm }]}>
        {loading ? (
          <ActivityIndicator color={primary ? colors.onPrimary : colors.primary} accessibilityElementsHidden />
        ) : null}
        <Text
          variant={primary ? 'bodyStrong' : 'label'}
          color={primary ? (disabled ? 'onDisabled' : 'onPrimary') : disabled ? 'textMuted' : 'primary'}
          style={primary ? styles.centered : undefined}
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
