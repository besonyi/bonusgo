import type { Locale } from '@bonusgo/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError } from '@/api/client';
import { useShopCards } from '@/cards/useShopCards';
import { errorMessage } from '@/i18n';
import { AlmostCard, DiscountCard, PointsCard, ReadyCard, ReceivedList, RewardSection } from '@/rewards/RewardCards';
import { isEmpty, rewardSections } from '@/rewards/sections';
import { useRewardHistory } from '@/rewards/useRewardHistory';
import { Button } from '@/theme/components/Button';
import { Text } from '@/theme/components/Text';
import { useTheme } from '@/theme/useTheme';

/** Quiet stand-ins with the rough shape of a section, shown only until the first answers. */
function Skeleton() {
  const { t } = useTranslation();
  const theme = useTheme();
  const bar = (width: `${number}%`, height: number) => (
    <View style={{ width, height, borderRadius: theme.radius.sm, backgroundColor: theme.colors.hairline }} />
  );
  return (
    <View accessible accessibilityLabel={t('common.loading')} style={{ gap: theme.spacing.md }}>
      {bar('40%', 20)}
      {[0, 1].map((i) => (
        <View key={i} style={{ gap: theme.spacing.md, padding: theme.spacing.lg, borderRadius: theme.radius.lg, backgroundColor: theme.colors.surface }}>
          {bar('60%', 18)}
          {bar('45%', 14)}
        </View>
      ))}
    </View>
  );
}

/**
 * Recompense (mock-up L2-Rewards): what the customer can use now and what is close, across every
 * shop. Ready stamp rewards, discounts that apply, points to spend, cards almost there, then the
 * rewards already received. Each section shows only when it has something.
 */
export default function Rewards() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { spacing } = theme;
  const locale = i18n.language as Locale;
  const cards = useShopCards();
  const history = useRewardHistory();
  const [pulling, setPulling] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const refetchCards = cards.refetch;
  const refetchHistory = history.refetch;
  const refetchAll = useCallback(() => Promise.allSettled([refetchCards(), refetchHistory()]), [refetchCards, refetchHistory]);

  // The first focus is the mount, which fetches already; later ones bring the tab up to date.
  const focusedBefore = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedBefore.current) void refetchAll();
      focusedBefore.current = true;
    }, [refetchAll]),
  );

  // "Now" for end dates and for the year of a received reward; taken again whenever the data changes.
  const now = useMemo(() => new Date(), [cards.dataUpdatedAt, history.dataUpdatedAt]);
  const sections = useMemo(() => rewardSections(cards.data ?? [], now), [cards.data, now]);
  const inks = useMemo(() => new Map((cards.data ?? []).map((c) => [c.businessId, c.inkColor])), [cards.data]);
  const received = history.data ?? [];

  const firstLoad = (cards.isPending && cards.fetchStatus !== 'idle') || (history.isPending && history.fetchStatus !== 'idle');
  const failed = (cards.isError && !cards.data) || (history.isError && !history.data);
  const failure = cards.error ?? history.error;
  const errorCode = failure instanceof ApiError ? failure.code : 'generic';

  let body: ReactElement;
  if (firstLoad) body = <Skeleton />;
  else if (failed) {
    body = (
      <View style={{ gap: spacing.md }}>
        <Text color="textMuted" accessibilityRole="alert">
          {errorMessage(errorCode)}
        </Text>
        <Button
          variant="quiet"
          label={t('common.retry')}
          loading={retrying}
          onPress={() => {
            setRetrying(true);
            void refetchAll().finally(() => setRetrying(false));
          }}
        />
      </View>
    );
  } else if (isEmpty(sections) && received.length === 0) {
    body = (
      <View style={{ gap: spacing.sm }}>
        <Text variant="bodyStrong">{t('rewards.empty')}</Text>
        <Text color="textMuted">{t('rewards.emptyHint')}</Text>
      </View>
    );
  } else {
    body = (
      <View style={{ gap: spacing.xxl }}>
        {sections.ready.length > 0 ? (
          <RewardSection title={t('rewards.ready')}>
            {sections.ready.map((item) => (
              <ReadyCard key={item.card.businessId} item={item} locale={locale} />
            ))}
          </RewardSection>
        ) : null}
        {sections.discounts.length > 0 ? (
          <RewardSection title={t('rewards.discounts')}>
            {sections.discounts.map((item) => (
              <DiscountCard key={item.card.businessId} item={item} locale={locale} />
            ))}
          </RewardSection>
        ) : null}
        {sections.points.length > 0 ? (
          <RewardSection title={t('rewards.points')}>
            {sections.points.map((item) => (
              <PointsCard key={item.card.businessId} item={item} />
            ))}
          </RewardSection>
        ) : null}
        {sections.almost.length > 0 ? (
          <RewardSection title={t('rewards.almost')}>
            {sections.almost.map((item) => (
              <AlmostCard key={`${item.kind}-${item.card.businessId}`} item={item} locale={locale} />
            ))}
          </RewardSection>
        ) : null}
        {received.length > 0 ? (
          <RewardSection title={t('rewards.history')}>
            <ReceivedList items={received} inks={inks} locale={locale} now={now} />
          </RewardSection>
        ) : null}
      </View>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.fill, { backgroundColor: theme.colors.background }]}>
      <ScrollView
        testID="rewards-list"
        contentContainerStyle={{ padding: spacing.xl, paddingTop: spacing.lg, gap: spacing.lg }}
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={() => {
              setPulling(true);
              void refetchAll().finally(() => setPulling(false));
            }}
            tintColor={theme.colors.primaryInk}
            colors={[theme.colors.primary]}
            progressBackgroundColor={theme.colors.surface}
          />
        }
      >
        <Text variant="title" accessibilityRole="header">
          {t('rewards.title')}
        </Text>
        {cards.isRefetchError || history.isRefetchError ? (
          <Text variant="caption" color="textMuted" accessibilityRole="alert" accessibilityLiveRegion="polite">
            {t('rewards.staleNotice')}
          </Text>
        ) : null}
        {body}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
