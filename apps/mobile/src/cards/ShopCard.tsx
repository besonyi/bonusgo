import { formatMdl, rewardText, type Locale, type ShopCard as ShopCardData } from '@bonusgo/shared';
import type { TFunction } from 'i18next';
import { Fragment, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { DiscountBar, discountProgress } from '@/theme/components/DiscountBar';
import { StampHoles } from '@/theme/components/StampHoles';
import { Text } from '@/theme/components/Text';
import { fonts, type Colors } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

type Summary = ShopCardData['summary'];
type Headline = { main: string; suffix?: string };
/** One programme's part of the card: what it draws, and what the card's one label says for it. */
type Section = { key: string; spoken: string[]; body: ReactNode };
type Tones = { fg: keyof Colors; muted: keyof Colors; ground: string };

/** The business's first letter, for the round badge. */
const initialOf = (name: string) => (Array.from(name.trim())[0] ?? '?').toLocaleUpperCase();

/** "01.03.2027", the date a discount ends (ruling 5 works in UTC). */
function shortDate(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
}

/** The figure at the top right: stamps if the shop runs them, else the discount (or the spend towards it), else points. */
function headlineOf(summary: Summary, t: TFunction, locale: Locale): Headline | null {
  const { stamps, discount, points } = summary;
  if (stamps) {
    const { stamps: count, target, readyRewards } = stamps.progress;
    return { main: String(readyRewards > 0 ? target : count), suffix: `/${target}` };
  }
  if (discount) return discount.percent > 0 ? { main: String(discount.percent), suffix: '%' } : { main: formatMdl(discount.spentMinor, locale) };
  if (points) return { main: String(points.balance), suffix: ` ${t('shopCard.pointsUnit', { count: points.balance })}` };
  return null;
}

function stampsSection(stamps: NonNullable<Summary['stamps']>, ink: string, tones: Tones, t: TFunction, locale: Locale): Section {
  const { stamps: count, target, readyRewards } = stamps.progress;
  const reward = rewardText(stamps, locale);
  const ready = readyRewards > 0;
  const readyText = readyRewards > 1 ? t('cards.rewardsReady', { count: readyRewards }) : t('cards.rewardReady');
  const line = ready ? `${readyText} · ${reward}` : t('shopCard.stampsLeft', { count: Math.max(target - 1 - count, 1), reward });
  // A ready card's progress already sits on the next card; it is said, not drawn, so the gold card stays full.
  const nextCard = ready && count > 0 ? t('shopCard.nextCard', { stamps: count, target }) : null;
  return {
    key: 'stamps',
    spoken: [t('shopCard.stampsCount', { stamps: ready ? target : count, target }), line, ...(nextCard ? [nextCard] : [])],
    body: (
      <View style={styles.section}>
        <StampHoles total={target} filled={ready ? target - 1 : count} ready={ready} ink={ink} rewardSlot />
        <Text variant={ready ? 'bodyStrong' : 'caption'} color={ready ? tones.fg : tones.muted} style={!ready && styles.semibold}>
          {line}
        </Text>
        {nextCard ? (
          <Text variant="caption" color={tones.muted}>
            {nextCard}
          </Text>
        ) : null}
      </View>
    ),
  };
}

function discountSection(
  discount: NonNullable<Summary['discount']>,
  isHeadline: boolean,
  ink: string,
  tones: Tones,
  t: TFunction,
  locale: Locale,
): Section {
  const { percent, spentMinor, levels, nextLevel, endsAt, enabled } = discount;
  const title = percent > 0 ? t('shopCard.discountNow', { percent }) : t('shopCard.spent', { amount: formatMdl(spentMinor, locale) });
  const lines: string[] = [];
  // Switched off, spend no longer grows (ruling 2): promise no next level, keep what was earned.
  if (nextLevel && enabled) {
    lines.push(t('shopCard.discountNext', { amount: formatMdl(nextLevel.spendMinor - spentMinor, locale), percent: nextLevel.percent }));
  } else if (!nextLevel && percent > 0) {
    lines.push(t('shopCard.discountTop', { percent }));
  }
  if (endsAt && percent > 0) lines.push(t('shopCard.discountEnds', { date: shortDate(endsAt) }));
  const marks = levels.map((level) => ({
    label: `${level.percent}%`,
    amount: formatMdl(level.spendMinor, locale),
    reached: spentMinor >= level.spendMinor,
  }));
  return {
    key: 'discount',
    spoken: [title, ...lines],
    body: (
      <View style={styles.section}>
        {isHeadline ? null : (
          <Text variant="bodyStrong" color={tones.fg}>
            {title}
          </Text>
        )}
        {marks.length > 0 ? (
          <DiscountBar levels={marks} progress={discountProgress(spentMinor, levels.map((l) => l.spendMinor))} ink={ink} ground={tones.ground} />
        ) : null}
        {lines.map((line) => (
          <Text key={line} variant="caption" color={tones.muted} style={styles.semibold}>
            {line}
          </Text>
        ))}
      </View>
    ),
  };
}

function pointsSection(points: NonNullable<Summary['points']>, isHeadline: boolean, tones: Tones, t: TFunction): Section {
  const balance = t('shopCard.points', { count: points.balance });
  // Spending points works whenever there are some (ruling 4); earning only while the programme is on.
  const rate = points.enabled ? t('shopCard.pointsEarn', { percent: points.percent }) : t('shopCard.pointsRate');
  return {
    key: 'points',
    spoken: [balance, rate],
    body: (
      <View style={styles.pointsRow}>
        {isHeadline ? null : (
          <Text variant="bodyStrong" color={tones.fg} style={styles.tabular}>
            {balance}
          </Text>
        )}
        <Text variant="caption" color={tones.muted}>
          {rate}
        </Text>
      </View>
    ),
  };
}

/** The ticket's perforation: a dashed line with a round notch cut from each edge. */
function TearLine({ color, ground }: { color: string; ground: string }) {
  return (
    <View style={styles.tear} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={[styles.notch, styles.notchLeft, { backgroundColor: ground }]} />
      <View style={styles.dashClip}>
        <View style={[styles.dash, { borderColor: color }]} />
      </View>
      <View style={[styles.notch, styles.notchRight, { backgroundColor: ground }]} />
    </View>
  );
}

/**
 * One business as a ticket (mock-up L2-Cards): a badge in the business colour, the name and
 * category, one headline figure; then, under a tear line, a part for each programme the shop runs
 * (stamp dots with the reward as the last slot, the discount levels, the points). A waiting stamp
 * reward turns the whole card gold. Read as one label: the headline once, the ready state once.
 */
export function ShopCard({ card, locale }: { card: ShopCardData; locale: Locale }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { colors, spacing } = theme;
  const { summary } = card;
  const { ink, on } = theme.inkFor(card.inkColor);
  const ready = (summary.stamps?.progress.readyRewards ?? 0) > 0;
  const tones: Tones = ready
    ? { fg: 'onAccentSoft', muted: 'onAccentSoftMuted', ground: colors.accentSoft }
    : { fg: 'text', muted: 'textMuted', ground: colors.surface };
  const category = i18n.exists(`categories.${card.category}`) && card.category !== 'other' ? t(`categories.${card.category}`) : null;
  const headline = headlineOf(summary, t, locale);
  const headlineSource = summary.stamps ? 'stamps' : summary.discount ? 'discount' : 'points';

  const sections: Section[] = [];
  if (summary.stamps) sections.push(stampsSection(summary.stamps, ink, tones, t, locale));
  if (summary.discount) sections.push(discountSection(summary.discount, headlineSource === 'discount', ink, tones, t, locale));
  if (summary.points) sections.push(pointsSection(summary.points, headlineSource === 'points', tones, t));

  const label = [card.businessName, ...(category ? [category] : []), ...sections.flatMap((s) => s.spoken)].join(', ');

  return (
    <View
      testID="shop-card"
      accessible
      accessibilityLabel={label}
      style={[
        { borderRadius: theme.radius.lg, backgroundColor: tones.ground },
        ready && { borderWidth: 1.5, borderColor: colors.accent },
      ]}
    >
      {/* The figure moves to its own line when the name needs the room: a long Russian word is never split. */}
      <View style={[styles.header, { columnGap: spacing.md, rowGap: spacing.xs, padding: spacing.lg }]}>
        <View style={[styles.badge, { backgroundColor: ink }]}>
          <Text variant="heading" maxFontSizeMultiplier={1.3} style={[styles.initial, { color: on }]}>
            {initialOf(card.businessName)}
          </Text>
        </View>
        <View style={styles.name}>
          <Text variant="bodyStrong" color={tones.fg}>
            {card.businessName}
          </Text>
          {category ? (
            <Text variant="caption" color={tones.muted}>
              {category}
            </Text>
          ) : null}
        </View>
        {headline ? (
          // An amount is longer than a count: one step smaller, so the name keeps its room.
          <Text variant={headline.suffix ? 'title' : 'heading'} color={tones.fg} maxFontSizeMultiplier={1.4} style={styles.headline}>
            {headline.main}
            {headline.suffix ? (
              <Text variant="label" color={tones.muted} style={styles.suffix}>
                {headline.suffix}
              </Text>
            ) : null}
          </Text>
        ) : null}
      </View>

      {sections.length > 0 ? (
        <>
          <TearLine color={ready ? colors.accent : colors.stampEmpty} ground={colors.background} />
          <View style={{ padding: spacing.lg, paddingTop: spacing.md, gap: spacing.lg }}>
            {sections.map((section, i) => (
              <Fragment key={section.key}>
                {i > 0 ? <View style={[styles.rule, { backgroundColor: ready ? colors.accent : colors.hairline }]} /> : null}
                {section.body}
              </Fragment>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const NOTCH = 18;

const styles = StyleSheet.create({
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  badge: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 18, lineHeight: 24 },
  name: { flexGrow: 1, flexShrink: 1, flexBasis: 140, gap: 1 },
  headline: { marginLeft: 'auto', textAlign: 'right', fontVariant: ['tabular-nums'] },
  suffix: { fontFamily: fonts.bold, fontSize: 15, letterSpacing: 0 },
  section: { gap: 10 },
  pointsRow: { gap: 2 },
  semibold: { fontFamily: fonts.semibold },
  tabular: { fontVariant: ['tabular-nums'] },
  tear: { height: NOTCH, justifyContent: 'center' },
  notch: { position: 'absolute', top: 0, width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2 },
  notchLeft: { left: -NOTCH / 2 },
  notchRight: { right: -NOTCH / 2 },
  dashClip: { height: 1.5, marginHorizontal: NOTCH / 2 + 6, overflow: 'hidden' },
  dash: { height: 6, borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 1 },
  rule: { height: StyleSheet.hairlineWidth },
});
