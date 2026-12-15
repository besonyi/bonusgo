import type { MyCard } from '@bonusgo/shared';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { StampHoles } from '@/theme/components/StampHoles';
import { Text } from '@/theme/components/Text';
import { useTheme } from '@/theme/useTheme';

/**
 * One business: name and `stamps/target`, the reward, and the card's holes. A ready reward tints
 * the row and adds a label; the holes then show progress on the next card. Read as one sentence.
 */
export function CardRow({ card }: { card: MyCard }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { colors } = theme;
  const { stamps, target, readyRewards } = card.progress;
  const reward = i18n.language === 'ru' ? card.rewardTextRu : card.rewardTextRo;
  const readyText =
    readyRewards > 1 ? t('cards.rewardsReady', { count: readyRewards }) : readyRewards === 1 ? t('cards.rewardReady') : null;
  const label = [t('cards.rowLabel', { business: card.businessName, stamps, target, reward }), readyText]
    .filter(Boolean)
    .join(', ');

  return (
    <View
      testID="card-row"
      accessible
      accessibilityLabel={label}
      style={[
        {
          gap: theme.spacing.md,
          padding: theme.spacing.lg,
          borderRadius: theme.radius.md,
          backgroundColor: readyText ? colors.primarySoft : colors.surface,
          borderColor: readyText ? colors.primary : colors.hairline,
          borderWidth: readyText ? 1.5 : 1,
        },
      ]}
    >
      {readyText ? (
        <View style={[styles.chip, { backgroundColor: colors.primary, borderRadius: theme.radius.pill, paddingHorizontal: theme.spacing.md }]}>
          <Text variant="label" color="onPrimary">
            {readyText}
          </Text>
        </View>
      ) : null}

      <View style={{ gap: theme.spacing.xs }}>
        <View style={[styles.titleLine, { gap: theme.spacing.md }]}>
          <Text variant="bodyStrong" style={styles.name}>
            {card.businessName}
          </Text>
          <Text variant="label" style={styles.count}>
            {`${stamps}/${target}`}
          </Text>
        </View>
        <Text variant="caption" color="textMuted">
          {reward}
        </Text>
      </View>

      <StampHoles total={target} filled={stamps} />
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { alignSelf: 'flex-start', paddingVertical: 4 },
  titleLine: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  name: { flexShrink: 1 },
  count: { fontVariant: ['tabular-nums'], paddingTop: 2 },
});
