import { Text as RNText } from 'react-native';
import { useTheme } from '../useTheme';

/**
 * "BonusGo" in Manrope ExtraBold, "Go" in gold. On the page "Bonus" is green; on the green member
 * card (`onPrimary`) it is white. Read as one word.
 */
export function Wordmark({ onPrimary = false }: { onPrimary?: boolean }) {
  const theme = useTheme();
  const { colors } = theme;
  return (
    <RNText
      accessible
      accessibilityRole="text"
      accessibilityLabel="BonusGo"
      style={[theme.typography.wordmark, { color: onPrimary ? colors.onPrimary : colors.primaryInk }]}
    >
      Bonus
      <RNText style={{ color: onPrimary ? colors.accent : colors.wordmarkAccent }}>Go</RNText>
    </RNText>
  );
}
