import type { MyCard } from '@bonusgo/shared';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { StampHoles } from '@/theme/components/StampHoles';
import { Text } from '@/theme/components/Text';
import { fonts } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

/** Categories with a name in the app; anything else shows no meta line. */
const NAMED_CATEGORIES = ['coffee', 'barber', 'beauty', 'car_wash'];

/** The business's first letter, for the tinted square. */
const initialOf = (name: string) => (Array.from(name.trim())[0] ?? '?').toLocaleUpperCase();

/**
 * One business: a tinted initial, the name and its category, `stamps/target`, the stamp dots
 * (gold while a reward is waiting), and how many are left to the reward. Read as one sentence.
 */
export function CardRow({ card }: { card: MyCard }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { stamps, target, readyRewards } = card.progress;
  const reward = i18n.language === 'ru' ? card.rewardTextRu : card.rewardTextRo;
  const readyText =
    readyRewards > 1 ? t('cards.rewardsReady', { count: readyRewards }) : readyRewards === 1 ? t('cards.rewardReady') : null;
  const label = [t('cards.rowLabel', { business: card.businessName, stamps, target, reward }), readyText]
    .filter(Boolean)
    .join(', ');
  const tint = theme.tintFor(card.category);

  return (
    <View
      testID="card-row"
      accessible
      accessibilityLabel={label}
      style={{ gap: theme.spacing.md, padding: theme.spacing.lg, borderRadius: theme.radius.lg, backgroundColor: theme.colors.surface }}
    >
      <View style={[styles.titleLine, { gap: theme.spacing.md }]}>
        <View style={[styles.initial, { backgroundColor: tint.tint, borderRadius: theme.radius.md }]}>
          <Text variant="heading" maxFontSizeMultiplier={1.3} style={{ color: tint.ink, fontSize: 18, lineHeight: 24 }}>
            {initialOf(card.businessName)}
          </Text>
        </View>
        <View style={styles.name}>
          <Text variant="bodyStrong">{card.businessName}</Text>
          {NAMED_CATEGORIES.includes(card.category) ? (
            <Text variant="caption" color="textMuted">
              {t(`categories.${card.category}`)}
            </Text>
          ) : null}
        </View>
        <Text variant="bodyStrong" style={styles.count}>
          {`${stamps}/${target}`}
        </Text>
      </View>

      <StampHoles total={target} filled={stamps} ready={readyRewards > 0} />

      <Text variant="caption" color="textMuted" style={styles.left}>
        {`${t('cards.left', { count: target - stamps })} `}
        <Text variant="caption" color="text" style={styles.left}>
          {reward}
        </Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  titleLine: { flexDirection: 'row', alignItems: 'center' },
  initial: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  name: { flex: 1, gap: 1 },
  count: { fontVariant: ['tabular-nums'] },
  left: { fontFamily: fonts.semibold },
});
