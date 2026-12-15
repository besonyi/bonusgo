import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../useTheme';
import { Icon } from './Icon';
import { Text } from './Text';

type Props = {
  /** danger: something failed or was refused. neutral: something to know (a wait, a hint). */
  tone?: 'danger' | 'neutral';
  title: string;
  body?: string | null;
  children?: ReactNode;
};

/**
 * A message that must not be missed: a bordered box with a punched mark, a bold title and a plain
 * sentence. A danger notice is announced as an alert. Used for failures at the till, where "did
 * it go through?" needs an answer at a glance.
 */
export function Notice({ tone = 'danger', title, body, children }: Props) {
  const theme = useTheme();
  const { colors } = theme;
  const danger = tone === 'danger';
  const mark = danger ? colors.danger : colors.textMuted;
  return (
    <View
      accessible
      accessibilityRole={danger ? 'alert' : undefined}
      accessibilityLiveRegion={danger ? 'assertive' : 'polite'}
      accessibilityLabel={body ? `${title}. ${body}` : title}
      style={[
        styles.box,
        {
          gap: theme.spacing.md,
          padding: theme.spacing.lg,
          borderRadius: theme.radius.md,
          borderWidth: danger ? 2 : 1,
          borderColor: danger ? colors.danger : colors.hairline,
          backgroundColor: colors.surface,
        },
      ]}
    >
      <View style={[styles.mark, { backgroundColor: mark }]}>
        <Icon name="alert" color={colors.surface} size={20} />
      </View>
      <View style={[styles.copy, { gap: theme.spacing.xs }]}>
        <Text variant="bodyStrong" color={danger ? 'danger' : 'text'}>
          {title}
        </Text>
        {body ? <Text variant="caption">{body}</Text> : null}
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'flex-start' },
  mark: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1 },
});
