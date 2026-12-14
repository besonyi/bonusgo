import { StyleSheet, View } from 'react-native';
import { useTheme } from '../useTheme';

/** Up to ten holes fit one row at 320 dp; larger cards split into two even rows. */
const MAX_PER_ROW = 10;
const MAX_HOLE = 22;

/**
 * A stamp card's progress as punched holes: `filled` solid ink, the rest empty outlines.
 * Decorative: the row that shows it carries the spoken "6 of 10".
 */
export function StampHoles({ total, filled }: { total: number; filled: number }) {
  const theme = useTheme();
  const { colors } = theme;
  const perRow = total <= MAX_PER_ROW ? total : Math.ceil(total / 2);
  const rows = Math.ceil(total / perRow);
  const gap = theme.spacing.sm - 2;

  return (
    <View style={{ gap }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {Array.from({ length: rows }, (_, row) => (
        <View key={row} testID="stamp-holes-row" style={[styles.row, { gap }]}>
          {Array.from({ length: perRow }, (_, col) => {
            const index = row * perRow + col;
            if (index >= total) return <View key={col} style={styles.hole} />; // keeps both rows the same hole size
            return (
              <View
                key={col}
                style={[
                  styles.hole,
                  { borderRadius: theme.radius.pill, borderWidth: 1.5 },
                  index < filled
                    ? { backgroundColor: colors.primary, borderColor: colors.primary }
                    : { borderColor: colors.border },
                ]}
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  hole: { flex: 1, maxWidth: MAX_HOLE, aspectRatio: 1 },
});
