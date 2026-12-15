import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { touchTarget } from '../tokens';
import { useTheme } from '../useTheme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export type SettingsRow = {
  icon: IconName;
  label: string;
  /** The current choice ("Română"); read with the label as one name. */
  value?: string;
  onPress: () => void;
  tone?: 'danger';
  /** The row's action is running: a spinner replaces the chevron and presses are ignored. */
  busy?: boolean;
};

/**
 * A white rounded group of settings rows: an icon tile, the label, the value and a chevron. Each row
 * is one button whose name is "label, value", at least 56 pt tall. A long label or value wraps: the
 * value moves under the label rather than being cut short.
 */
export function SettingsGroup({ rows }: { rows: SettingsRow[] }) {
  const theme = useTheme();
  const { colors } = theme;
  return (
    <View style={[styles.group, { borderRadius: theme.radius.lg, backgroundColor: colors.surface }]}>
      {rows.map((row, i) => {
        const danger = row.tone === 'danger';
        const ink = danger ? colors.danger : colors.primaryInk;
        return (
          <Pressable
            key={row.label}
            accessibilityRole="button"
            accessibilityLabel={row.value ? `${row.label}, ${row.value}` : row.label}
            accessibilityState={{ busy: !!row.busy, disabled: !!row.busy }}
            disabled={row.busy}
            onPress={row.onPress}
            style={({ pressed }) => [
              styles.row,
              {
                gap: theme.spacing.md,
                paddingHorizontal: theme.spacing.lg,
                paddingVertical: theme.spacing.md,
                backgroundColor: pressed ? colors.primarySoft : 'transparent',
                borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth * 2,
                borderTopColor: colors.hairline,
              },
            ]}
          >
            <View style={[styles.tile, { borderRadius: theme.radius.sm, backgroundColor: colors.background }]}>
              <Icon name={row.icon} color={ink} size={20} />
            </View>
            <View style={[styles.copy, { columnGap: theme.spacing.md }]}>
              <Text variant="bodyStrong" color={danger ? 'danger' : 'text'} style={styles.label}>
                {row.label}
              </Text>
              {row.value ? (
                <Text variant="label" color="textMuted">
                  {row.value}
                </Text>
              ) : null}
            </View>
            {row.busy ? <ActivityIndicator color={colors.primaryInk} /> : <Icon name="chevronRight" color={colors.textMuted} size={20} />}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: touchTarget + 12 },
  tile: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between' },
  label: { flexShrink: 1 },
});
