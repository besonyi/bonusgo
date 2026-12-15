import { StyleSheet, View } from 'react-native';
import { useTheme } from '../useTheme';
import { Icon } from './Icon';

/** Up to ten dots fit one row at 320 dp; larger cards split into two even rows. */
const MAX_PER_ROW = 10;
const MAX_DOT = { regular: 22, large: 30 } as const;
const GIFT = { regular: 13, large: 18 } as const;

type Props = {
  total: number;
  filled: number;
  /** large: the till, read at arm's length. */
  size?: keyof typeof MAX_DOT;
  /** A reward is ready on this card: earned stamps turn gold. */
  ready?: boolean;
  /** Drawn on the green itself (a result card): earned stamps are white, empty ones a faint ring. */
  onInk?: boolean;
  /** Colour of earned stamps when no reward is ready (a business's card colour); the green otherwise. */
  ink?: string;
  /**
   * Ruling 10: the last of `total` slots is the reward itself (the Nth visit), drawn as a gift in a
   * ring, gold and filled once the reward is ready.
   */
  rewardSlot?: boolean;
};

/**
 * A stamp card's progress as round dots: `filled` solid green (gold when a reward is ready), the
 * rest empty rings. Decorative: the row that shows it carries the spoken "6 of 10".
 */
export function StampHoles({ total, filled, size = 'regular', ready = false, onInk = false, ink: cardInk, rewardSlot = false }: Props) {
  const theme = useTheme();
  const { colors } = theme;
  const perRow = total <= MAX_PER_ROW ? total : Math.ceil(total / 2);
  const rows = Math.ceil(total / perRow);
  const gap = size === 'large' ? theme.spacing.sm : theme.spacing.sm - 2;
  const ink = onInk ? colors.onPrimary : ready ? colors.accent : (cardInk ?? colors.primary);
  const dot = { maxWidth: MAX_DOT[size] };

  return (
    <View style={{ gap }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {Array.from({ length: rows }, (_, row) => (
        <View key={row} testID="stamp-holes-row" style={[styles.row, { gap }]}>
          {Array.from({ length: perRow }, (_, col) => {
            const index = row * perRow + col;
            if (index >= total) return <View key={col} style={[styles.dot, dot]} />; // keeps both rows the same dot size
            if (rewardSlot && index === total - 1) {
              return (
                <View
                  key={col}
                  testID="stamp-reward-slot"
                  style={[
                    styles.dot,
                    styles.center,
                    dot,
                    { borderRadius: theme.radius.pill, borderWidth: 2, borderColor: ready ? colors.accent : colors.stampEmpty },
                    ready && { backgroundColor: colors.accent },
                  ]}
                >
                  <Icon name="gift" size={GIFT[size]} color={ready ? colors.onAccent : colors.textMuted} />
                </View>
              );
            }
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
  center: { alignItems: 'center', justifyContent: 'center' },
});
