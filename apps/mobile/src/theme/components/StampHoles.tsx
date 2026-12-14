import { StyleSheet, View } from 'react-native';
import { useTheme } from '../useTheme';

/** Up to ten holes fit one row at 320 dp; larger cards split into two even rows. */
const MAX_PER_ROW = 10;
const MAX_HOLE = { regular: 22, large: 30 } as const;

type Props = {
  total: number;
  filled: number;
  /** large: the till, read at arm's length. */
  size?: keyof typeof MAX_HOLE;
  /** Drawn on the ink itself (a result ticket): holes are punched out in `onPrimary`. */
  onInk?: boolean;
};

/**
 * A stamp card's progress as punched holes: `filled` solid ink, the rest empty outlines.
 * Decorative: the row that shows it carries the spoken "6 of 10".
 */
export function StampHoles({ total, filled, size = 'regular', onInk = false }: Props) {
  const theme = useTheme();
  const { colors } = theme;
  const perRow = total <= MAX_PER_ROW ? total : Math.ceil(total / 2);
  const rows = Math.ceil(total / perRow);
  const gap = theme.spacing.sm - 2;
  const ink = onInk ? colors.onPrimary : colors.primary;
  const hole = { maxWidth: MAX_HOLE[size] };

  return (
    <View style={{ gap }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {Array.from({ length: rows }, (_, row) => (
        <View key={row} testID="stamp-holes-row" style={[styles.row, { gap }]}>
          {Array.from({ length: perRow }, (_, col) => {
            const index = row * perRow + col;
            if (index >= total) return <View key={col} style={[styles.hole, hole]} />; // keeps both rows the same hole size
            return (
              <View
                key={col}
                style={[
                  styles.hole,
                  hole,
                  { borderRadius: theme.radius.pill, borderWidth: 1.5 },
                  index < filled
                    ? { backgroundColor: ink, borderColor: ink }
                    : { borderColor: onInk ? colors.onPrimary : colors.border, opacity: onInk ? 0.55 : 1 },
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
  hole: { flex: 1, aspectRatio: 1 },
});
