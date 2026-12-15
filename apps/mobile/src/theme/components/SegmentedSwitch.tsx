import { Pressable, StyleSheet, View } from 'react-native';
import { touchTarget } from '../tokens';
import { useTheme } from '../useTheme';
import { Text } from './Text';

type Option<T extends string> = { value: T; label: string; accessibilityLabel: string };

type Props<T extends string> = {
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
};

/** A small two-or-three way switch, e.g. RO | RU. Each option is a radio with a 44 pt target. */
export function SegmentedSwitch<T extends string>({ options, value, onChange, accessibilityLabel }: Props<T>) {
  const theme = useTheme();
  const { colors } = theme;
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.hairline, borderRadius: theme.radius.md, padding: 3 }]}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.accessibilityLabel}
            accessibilityState={{ checked: selected }}
            onPress={() => {
              if (!selected) onChange(option.value);
            }}
            style={({ pressed }) => [
              styles.option,
              {
                borderRadius: theme.radius.sm,
                paddingHorizontal: theme.spacing.md,
                backgroundColor: selected ? colors.inverse : pressed ? colors.hairline : 'transparent',
              },
              pressed && !selected && styles.pressed,
            ]}
          >
            <Text variant="label" color={selected ? 'onInverse' : 'text'}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', borderWidth: 1, alignSelf: 'flex-start' },
  option: { minHeight: touchTarget, minWidth: touchTarget, alignItems: 'center', justifyContent: 'center' },
  pressed: { transform: [{ scale: 0.96 }] },
});
