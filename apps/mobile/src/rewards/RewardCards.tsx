import { formatMdl, rewardText, type Locale, type RewardHistoryItem } from '@bonusgo/shared';
import { router } from 'expo-router';
import { Fragment, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { BusinessBadge } from '@/cards/BusinessBadge';
import { TearLine } from '@/cards/TearLine';
import { Button } from '@/theme/components/Button';
import { Icon } from '@/theme/components/Icon';
import { StampHoles } from '@/theme/components/StampHoles';
import { Text } from '@/theme/components/Text';
import { fonts } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import { formatDay, formatReceived, keepTogether } from '@/i18n/dates';
import type { AlmostItem, DiscountItem, PointsItem, ReadyItem } from './sections';

/** A section of the tab: its heading, then its cards. Only drawn when it has something. */
export function RewardSection({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.spacing.md }}>
      <Text variant="bodyStrong" accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </Text>
      {children}
    </View>
  );
}

/** Pregătită acum: a gold ticket for a waiting stamp reward, and the button that shows the code at the till. */
export function ReadyCard({ item, locale }: { item: ReadyItem; locale: Locale }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { colors, spacing } = theme;
  const { card, stamps } = item;
  const reward = rewardText(stamps, locale);
  const count = stamps.progress.readyRewards;
  const readyText = count > 1 ? t('cards.rewardsReady', { count }) : t('cards.rewardReady');

  return (
    <View
      testID="reward-ready"
      style={{ borderRadius: theme.radius.xl, borderWidth: 1.5, borderColor: colors.accent, backgroundColor: colors.accentSoft }}
    >
      <View accessible accessibilityLabel={[reward, card.businessName, readyText].join(', ')} style={[styles.row, styles.top, { padding: spacing.lg, gap: spacing.md }]}>
        <View style={[styles.giftBadge, { backgroundColor: colors.accent }]}>
          <Icon name="gift" color={colors.onAccent} size={26} />
        </View>
        <View style={styles.grow}>
          <Text variant="heading" color="onAccentSoft" style={styles.readyTitle}>
            {reward}
          </Text>
          <Text variant="label" color="onAccentSoftMuted">
            {card.businessName}
          </Text>
          {/* One reward: the gold says it. Several: the count is the news. */}
          {count > 1 ? (
            <Text variant="caption" color="onAccentSoftMuted" style={styles.semibold}>
              {readyText}
            </Text>
          ) : null}
        </View>
      </View>
      <TearLine color={colors.accent} ground={colors.background} />
      <View style={{ padding: spacing.lg, paddingTop: spacing.sm }}>
        <Button variant="inverse" icon="qr" label={t('rewards.showCode')} accessibilityHint={reward} onPress={() => router.navigate('/qr')} />
      </View>
    </View>
  );
}

/** Reducerile mele: a card in the business colour with the percent large, and until when it applies. */
export function DiscountCard({ item, locale }: { item: DiscountItem; locale: Locale }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { spacing } = theme;
  const { card, discount } = item;
  const { ink, on } = theme.inkFor(card.inkColor);
  const terms = discount.endsAt
    ? `${t('rewards.discountEvery')} · ${t('rewards.discountValid', { date: formatDay(discount.endsAt, locale) })}`
    : t('rewards.discountEvery');

  return (
    <View
      testID="reward-discount"
      accessible
      accessibilityLabel={[card.businessName, t('shopCard.discountNow', { percent: discount.percent }), terms].join(', ')}
      style={{ borderRadius: theme.radius.xl, backgroundColor: ink, padding: spacing.lg, gap: spacing.lg }}
    >
      <View style={[styles.row, { gap: spacing.md }]}>
        <BusinessBadge name={card.businessName} inkColor={card.inkColor} inverted />
        <Text variant="bodyStrong" style={[styles.grow, { color: on }]}>
          {card.businessName}
        </Text>
      </View>
      {/* The percent moves under the terms when they need the width. */}
      <View style={[styles.wrapRow, { columnGap: spacing.md }]}>
        <Text variant="caption" style={[styles.terms, styles.semibold, { color: on }]}>
          {terms}
        </Text>
        <Text variant="title" maxFontSizeMultiplier={1.4} style={[styles.percent, { color: on }]}>
          {`${discount.percent}%`}
        </Text>
      </View>
    </View>
  );
}

/** Punctele mele: the balance, which pays at the till whether or not the shop still gives points (ruling 4, 6). */
export function PointsCard({ item }: { item: PointsItem }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { spacing } = theme;
  const { card, points } = item;

  return (
    <View
      testID="reward-points"
      accessible
      accessibilityLabel={[card.businessName, t('shopCard.points', { count: points.balance }), t('rewards.pointsSpend')].join(', ')}
      style={[styles.wrapRow, { borderRadius: theme.radius.lg, backgroundColor: theme.colors.surface, padding: spacing.lg, columnGap: spacing.md, rowGap: spacing.xs }]}
    >
      <BusinessBadge name={card.businessName} inkColor={card.inkColor} />
      <View style={styles.name}>
        <Text variant="bodyStrong">{card.businessName}</Text>
        <Text variant="caption" color="textMuted">
          {t('rewards.pointsSpend')}
        </Text>
      </View>
      <Text variant="heading" maxFontSizeMultiplier={1.4} style={styles.figure}>
        {points.balance}
        <Text variant="label" color="textMuted">
          {` ${t('shopCard.pointsUnit', { count: points.balance })}`}
        </Text>
      </Text>
    </View>
  );
}

/** Aproape gata: a stamp card one or two visits from its reward, or a discount close to its next level. */
export function AlmostCard({ item, locale }: { item: AlmostItem; locale: Locale }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { colors, spacing } = theme;
  const { card } = item;
  const { ink } = theme.inkFor(card.inkColor);

  let title: string;
  let line: string;
  let progress: ReactNode;
  if (item.kind === 'stamps') {
    title = rewardText(item.stamps, locale);
    line = t('rewards.almostStamps', { business: card.businessName, count: item.left });
    const { stamps, target } = item.stamps.progress;
    progress = <StampHoles total={target} filled={stamps} ink={ink} rewardSlot />;
  } else {
    title = t('rewards.almostDiscount', { percent: item.nextLevel.percent });
    line = t('rewards.almostDiscountLeft', { business: card.businessName, amount: keepTogether(formatMdl(item.leftMinor, locale)) });
    // From the level already reached (or nothing) to the next one.
    const from = item.discount.levels.filter((l) => l.spendMinor <= item.discount.spentMinor).at(-1)?.spendMinor ?? 0;
    const share = (item.discount.spentMinor - from) / (item.nextLevel.spendMinor - from);
    progress = (
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.track, { backgroundColor: colors.stampEmpty, borderRadius: theme.radius.pill }]}>
        <View style={{ width: `${Math.round(Math.min(Math.max(share, 0), 1) * 100)}%`, height: '100%', borderRadius: theme.radius.pill, backgroundColor: ink }} />
      </View>
    );
  }

  return (
    <View
      testID="reward-almost"
      accessible
      accessibilityLabel={[title, line].join(', ')}
      style={[styles.row, styles.top, { borderRadius: theme.radius.lg, backgroundColor: colors.surface, padding: spacing.lg, gap: spacing.md }]}
    >
      <BusinessBadge name={card.businessName} inkColor={card.inkColor} />
      <View style={[styles.grow, { gap: spacing.sm }]}>
        <Text variant="bodyStrong">{title}</Text>
        {progress}
        <Text variant="caption" color="textMuted" style={styles.semibold}>
          {line}
        </Text>
      </View>
    </View>
  );
}

/**
 * Primite: rewards already received, one white card with a row each, newest first. History items
 * carry no card colour: `inks` maps a business to its colour from the shop cards (the green otherwise).
 */
export function ReceivedList({ items, inks, locale, now }: { items: RewardHistoryItem[]; inks: Map<string, string>; locale: Locale; now: Date }) {
  const theme = useTheme();
  const { colors, spacing } = theme;
  return (
    <View style={{ borderRadius: theme.radius.lg, backgroundColor: colors.surface }}>
      {items.map((item, i) => {
        const reward = rewardText(item, locale);
        const line = `${item.businessName} · ${formatReceived(item.redeemedAt, locale, now)}`;
        return (
          <Fragment key={`${item.businessId}-${item.redeemedAt}-${i}`}>
            {i > 0 ? <View style={[styles.rule, { backgroundColor: colors.hairline, marginHorizontal: spacing.lg }]} /> : null}
            <View
              testID="reward-received"
              accessible
              accessibilityLabel={`${reward}, ${line}`}
              style={[styles.row, { padding: spacing.lg, paddingVertical: spacing.md, gap: spacing.md }]}
            >
              <BusinessBadge name={item.businessName} inkColor={inks.get(item.businessId) ?? ''} />
              <View style={styles.grow}>
                <Text variant="bodyStrong">{reward}</Text>
                <Text variant="caption" color="textMuted">
                  {line}
                </Text>
              </View>
              <Icon name="check" color={colors.primaryInk} size={20} />
            </View>
          </Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { fontSize: 18, lineHeight: 24 },
  row: { flexDirection: 'row', alignItems: 'center' },
  top: { alignItems: 'flex-start' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  grow: { flex: 1, gap: 2 },
  name: { flexGrow: 1, flexShrink: 1, flexBasis: 140, gap: 2 },
  figure: { marginLeft: 'auto', fontVariant: ['tabular-nums'] },
  giftBadge: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  readyTitle: { fontSize: 20, lineHeight: 26 },
  terms: { flexGrow: 1, flexShrink: 1, flexBasis: 160 },
  percent: { marginLeft: 'auto', fontSize: 44, lineHeight: 50, fontVariant: ['tabular-nums'] },
  semibold: { fontFamily: fonts.semibold },
  track: { height: 6, overflow: 'hidden' },
  rule: { height: StyleSheet.hairlineWidth },
});
