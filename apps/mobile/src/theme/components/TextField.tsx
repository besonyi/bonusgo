import { useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { touchTarget } from '../tokens';
import { useTheme } from '../useTheme';
import { Text } from './Text';

/** 30 pt digits at 1.3x with 10 pt tracking: six take about 240 dp, inside a 320 dp screen's field. */
const CODE_MAX_FONT_SCALE = 1.3;

type Props = Omit<TextInputProps, 'style'> & {
  label: string;
  /** Shown under the field and announced; the field edge turns red. */
  error?: string | null;
  /** A second line under the error, e.g. how long to wait. */
  note?: string | null;
  /** Larger, letter-spaced digits for the one-time code; their scaling is capped so six fit at 320 dp. */
  large?: boolean;
};

export function TextField({ label, error, note, large = false, onFocus, onBlur, ...input }: Props) {
  const theme = useTheme();
  const { colors } = theme;
  const [focused, setFocused] = useState(false);
  const edge = error ? colors.danger : focused ? colors.primaryInk : colors.border;

  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Text variant="label" importantForAccessibility="no" accessibilityElementsHidden>
        {label}
      </Text>
      <TextInput
        {...input}
        accessibilityLabel={label}
        placeholderTextColor={colors.textMuted}
        selectionColor={colors.primaryInk}
        cursorColor={colors.primaryInk}
        maxFontSizeMultiplier={large ? CODE_MAX_FONT_SCALE : input.maxFontSizeMultiplier}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          large ? theme.typography.code : theme.typography.bodyStrong,
          styles.input,
          {
            color: colors.text,
            backgroundColor: colors.surface,
            borderColor: edge,
            borderWidth: focused || error ? 2 : 1.5,
            borderRadius: theme.radius.md,
            paddingHorizontal: theme.spacing.lg - 2,
            minHeight: large ? 64 : 54,
          },
        ]}
      />
      {error ? (
        <Text variant="caption" color="danger" accessibilityRole="alert" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      {note ? (
        <Text variant="caption" color="textMuted">
          {note}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: touchTarget, paddingVertical: 12 },
});
