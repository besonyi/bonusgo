import { StyleSheet, View } from 'react-native';
import { fonts } from '../tokens';
import { useTheme } from '../useTheme';
import { Text } from './Text';

type Level = { label: string; amount: string; reached: boolean };

type Props = {
  /** Every level in order, already formatted: `3%` and its spend threshold (`formatMdl`). */
  levels: Level[];
  /** How far along the track the customer is, 0–1, in level steps (see `discountProgress`). */
  progress: number;
  /** The business's card colour as drawn (`theme.inkFor`). */
  ink: string;
  /** The card's own colour, which fills the empty rings so the track does not show through. */
  ground: string;
};

const DOT = 14;
const TRACK = 4;

/**
 * Where a spend sits on a track whose levels are evenly spaced (each one in the middle of its own
 * column), so five levels never crowd each other however far apart their amounts are: before the
 * first level the bar grows towards it, between two levels it moves in proportion, past the last
 * it is full.
 */
export function discountProgress(spentMinor: number, thresholds: number[]): number {
  const n = thresholds.length;
  if (n === 0) return 0;
  const step = 1 / n;
  const first = thresholds[0]!;
  if (spentMinor < first) return (step / 2) * (spentMinor / first);
  for (let i = 0; i < n - 1; i++) {
    const from = thresholds[i]!;
    const to = thresholds[i + 1]!;
    if (spentMinor < to) return step * (i + 0.5 + (spentMinor - from) / (to - from));
  }
  return 1;
}

/**
 * A discount card's levels as dots on a track: reached levels filled in the business colour, the
 * rest empty rings, each with its percent and the spend it needs below. Decorative: the card that
 * shows it says the percent and the next level in words.
 */
export function DiscountBar({ levels, progress, ink, ground }: Props) {
  const theme = useTheme();
  const { colors } = theme;
  const fill = `${Math.round(Math.min(Math.max(progress, 0), 1) * 1000) / 10}%` as const;

  return (
    <View testID="discount-bar" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ gap: theme.spacing.xs }}>
      <View style={styles.trackRow}>
        <View style={[styles.track, { backgroundColor: colors.stampEmpty, borderRadius: theme.radius.pill }]}>
          <View style={{ width: fill, height: TRACK, borderRadius: theme.radius.pill, backgroundColor: ink }} />
        </View>
        {levels.map((level) => (
          <View key={level.label} style={styles.column}>
            <View
              style={[
                styles.dot,
                { borderRadius: theme.radius.pill, borderColor: level.reached ? ink : colors.stampEmpty },
                { backgroundColor: level.reached ? ink : ground },
              ]}
            />
          </View>
        ))}
      </View>
      <View style={styles.labels}>
        {levels.map((level) => (
          <View key={level.label} style={[styles.column, { paddingHorizontal: 2 }]}>
            <Text variant="label" maxFontSizeMultiplier={1.6} style={[styles.center, styles.figure]}>
              {level.label}
            </Text>
            <Text variant="caption" color="textMuted" maxFontSizeMultiplier={1.6} style={[styles.center, styles.amount]}>
              {level.amount}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  trackRow: { flexDirection: 'row', alignItems: 'center', minHeight: DOT + 4 },
  track: { position: 'absolute', left: 0, right: 0, height: TRACK, overflow: 'hidden' },
  column: { flex: 1, alignItems: 'center' },
  dot: { width: DOT, height: DOT, borderWidth: 2 },
  labels: { flexDirection: 'row' },
  center: { textAlign: 'center' },
  figure: { fontVariant: ['tabular-nums'] },
  amount: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, fontVariant: ['tabular-nums'] },
});
