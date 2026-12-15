import { Pressable, StyleSheet, View } from 'react-native';
import { palettes, touchTarget } from '../tokens';
import { useTheme } from '../useTheme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type Option<T extends string> = { value: T; label: string; accessibilityLabel: string; icon?: IconName };

type Props<T extends string> = {
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
  /** Options share the full width (the Client / Casier switch) instead of hugging their labels. */
  stretch?: boolean;
  /** The fill of the chosen option: the dark one by default, the green for the customer side. */
  selectedTone?: 'inverse' | 'primary';
  /** On the sign-in art: a dark veil with white labels, the chosen one a white pill. Same in both schemes. */
  onArt?: boolean;
};

/** A small two-or-three way switch, e.g. RO | RU. Each option is a radio with a 44 pt target. */
export function SegmentedSwitch<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  stretch = false,
  selectedTone = 'inverse',
  onArt = false,
}: Props<T>) {
  const theme = useTheme();
  const { colors } = theme;
  const chosenFill = onArt ? palettes.light.surface : selectedTone === 'primary' ? colors.primary : colors.inverse;
  const chosenInk = onArt ? palettes.light.text : selectedTone === 'primary' ? colors.onPrimary : colors.onInverse;
  const restInk = onArt ? palettes.light.onPrimary : colors.text;
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.group,
        stretch ? styles.stretch : styles.hug,
        onArt
          ? { backgroundColor: colors.artControl, borderRadius: theme.radius.pill, padding: 3 }
          : { backgroundColor: colors.surface, borderColor: colors.hairline, borderWidth: 1, borderRadius: theme.radius.md, padding: 3 },
      ]}
    >
      {options.map((option) => {
        const selected = option.value === value;
        const ink = selected ? chosenInk : restInk;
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
              stretch && styles.grow,
              {
                gap: theme.spacing.sm,
                borderRadius: onArt ? theme.radius.pill : theme.radius.sm,
                paddingHorizontal: theme.spacing.md,
                backgroundColor: selected ? chosenFill : pressed ? (onArt ? colors.artControl : colors.hairline) : 'transparent',
              },
              pressed && !selected && styles.pressed,
            ]}
          >
            {option.icon ? <Icon name={option.icon} color={ink} size={18} /> : null}
            <Text variant="label" style={[styles.label, { color: ink }]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row' },
  hug: { alignSelf: 'flex-start' },
  stretch: { alignSelf: 'stretch' },
  option: { flexDirection: 'row', minHeight: touchTarget, minWidth: touchTarget, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1, flexBasis: 0 },
  label: { flexShrink: 1, textAlign: 'center' },
  pressed: { transform: [{ scale: 0.96 }] },
});
