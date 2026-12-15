import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon } from '@/theme/components/Icon';
import { Text } from '@/theme/components/Text';
import { touchTarget } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import type { BillKey } from './scanMachine';

type Props = {
  onKey: (key: BillKey) => void;
  /** A long press on the erase key clears the whole amount. */
  onClear: () => void;
  disabled?: boolean;
  /** Short phones: keys at the 44 pt floor, so the amount and the confirm stay in view. */
  compact?: boolean;
};

const ROWS: readonly (readonly BillKey[])[] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  [',', '0', 'back'],
];
/** Taller than the 44 pt floor: it is tapped all day, often without looking. */
const KEY_HEIGHT = touchTarget + 8;

/**
 * The till's number pad for a bill amount. It only reports keys; what a key does to the amount
 * (one comma, two decimals at most) is `typeBill` in the scan machine. No sound, no motion: the
 * key darkens under the thumb and the amount above changes.
 */
export function BillKeypad({ onKey, onClear, disabled = false, compact = false }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { colors } = theme;
  return (
    <View style={{ gap: theme.spacing.sm }}>
      {ROWS.map((row) => (
        <View key={row.join('')} style={[styles.row, { gap: theme.spacing.sm }]}>
          {row.map((key) => {
            const label = key === ',' ? t('scan.bill.comma') : key === 'back' ? t('scan.bill.erase') : key;
            return (
              <Pressable
                key={key}
                testID={`key-${key}`}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ disabled }}
                disabled={disabled}
                onPress={() => onKey(key)}
                onLongPress={key === 'back' ? onClear : undefined}
                style={({ pressed }) => [
                  styles.key,
                  { minHeight: compact ? touchTarget : KEY_HEIGHT },
                  {
                    borderRadius: theme.radius.md,
                    backgroundColor: key === 'back' ? 'transparent' : pressed ? colors.hairline : colors.surface,
                  },
                  key === 'back' && pressed ? { backgroundColor: colors.hairline } : null,
                  pressed && styles.pressed,
                ]}
              >
                {key === 'back' ? (
                  <Icon name="chevronLeft" color={disabled ? colors.textMuted : colors.text} />
                ) : (
                  <Text variant="heading" color={disabled ? 'textMuted' : 'text'} style={styles.digits} maxFontSizeMultiplier={1.3}>
                    {key}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  key: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  digits: { fontVariant: ['tabular-nums'] },
  pressed: { transform: [{ scale: 0.97 }] },
});
