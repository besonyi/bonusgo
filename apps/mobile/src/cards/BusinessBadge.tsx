import { StyleSheet, View } from 'react-native';
import { Text } from '@/theme/components/Text';
import { useTheme } from '@/theme/useTheme';

/** The business's first letter, for the round badge. */
const initialOf = (name: string) => (Array.from(name.trim())[0] ?? '?').toLocaleUpperCase();

/**
 * A business's round badge: its first letter on its card colour (`theme.inkFor`). `inverted` swaps
 * the two, for a badge drawn on a card that is itself in the business colour. Decorative: the
 * name beside it is what is read.
 */
export function BusinessBadge({ name, inkColor, inverted = false }: { name: string; inkColor: string; inverted?: boolean }) {
  const { ink, on } = useTheme().inkFor(inkColor);
  return (
    <View style={[styles.badge, { backgroundColor: inverted ? on : ink }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Text variant="heading" maxFontSizeMultiplier={1.3} style={[styles.initial, { color: inverted ? ink : on }]}>
        {initialOf(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 18, lineHeight: 24 },
});
