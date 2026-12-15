import { StyleSheet, View } from 'react-native';
import { useTheme } from '../useTheme';

/** Up to ten dots fit one row at 320 dp; larger cards split into two even rows. */
const MAX_PER_ROW = 10;
const MAX_DOT = { regular: 22, large: 30 } as const;

type Props = {
  total: number;
  filled: number;
  /** large: the till, read at arm's length. */
  size?: keyof typeof MAX_DOT;
  /** A reward is ready on this card: earned stamps turn gold. */
  ready?: boolean;
  /** Drawn on the green itself (a result card): earned stamps are white, empty ones a faint ring. */
  onInk?: boolean;
};

/**
 * A stamp card's progress as round dots: `filled` solid green (gold when a reward is ready), the
 * rest empty rings. Decorative: the row that shows it carries the spoken "6 of 10".
 */
export function StampHoles({ total, filled, size = 'regular', ready = false, onInk = false }: Props) {
  const theme = useTheme();
  const { colors } = theme;
  const perRow = total <= MAX_PER_ROW ? total : Math.ceil(total / 2);
  const rows = Math.ceil(total / perRow);
  const gap = size === 'large' ? theme.spacing.sm : theme.spacing.sm - 2;
  const ink = onInk ? colors.onPrimary : ready ? colors.accent : colors.primary;
  const dot = { maxWidth: MAX_DOT[size] };

  return (
    <View style={{ gap }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {Array.from({ length: rows }, (_, row) => (
        <View key={row} testID="stamp-holes-row" style={[styles.row, { gap }]}>
          {Array.from({ length: perRow }, (_, col) => {
            const index = row * perRow + col;
            if (index >= total) return <View key={col} style={[styles.dot, dot]} />; // keeps both rows the same dot size
            return (
              <View
                key={col}
                style={[
                  styles.dot,
                  dot,
                  { borderRadius: theme.radius.pill, borderWidth: 2 },
                  index < filled
                    ? { backgroundColor: ink, borderColor: ink }
                    : { borderColor: onInk ? colors.onPrimary : colors.stampEmpty, opacity: onInk ? 0.5 : 1 },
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
  dot: { flex: 1, aspectRatio: 1 },
});
