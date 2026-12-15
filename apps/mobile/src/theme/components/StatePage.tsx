import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../useTheme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type Props = {
  icon: IconName;
  title?: string;
  body: string;
  /** The way on, at the bottom in thumb reach: the main action first. */
  actions: ReactNode;
};

/**
 * A whole-page state of staff mode with nothing to scan (no access, no camera): a large round mark,
 * the title and the sentence centred, the actions at the bottom. The mark is decoration.
 */
export function StatePage({ icon, title, body, actions }: Props) {
  const theme = useTheme();
  const { colors } = theme;
  return (
    <View style={[styles.fill, { gap: theme.spacing.xxl }]}>
      <View style={[styles.middle, { gap: theme.spacing.md }]}>
        <View
          style={[styles.ring, { borderColor: colors.hairline, marginBottom: theme.spacing.sm }]}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          <View style={[styles.mark, { backgroundColor: colors.inverse }]}>
            <Icon name={icon} color={colors.onInverse} size={40} />
          </View>
        </View>
        {title ? (
          <Text variant="heading" accessibilityRole="header" style={styles.center}>
            {title}
          </Text>
        ) : null}
        <Text color="textMuted" style={styles.center}>
          {body}
        </Text>
      </View>
      <View style={{ gap: theme.spacing.md }}>{actions}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flexGrow: 1, justifyContent: 'space-between' },
  middle: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  ring: { borderWidth: 10, borderRadius: 64, padding: 0 },
  mark: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center', alignSelf: 'stretch' },
});
