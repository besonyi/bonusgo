import { formatMemberCode, type Locale, type ShopCard as ShopCardData } from '@bonusgo/shared';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError } from '@/api/client';
import { useSession } from '@/auth/session';
import { ShopCard } from '@/cards/ShopCard';
import { useShopCards } from '@/cards/useShopCards';
import { spokenDigits } from '@/qr/spokenDigits';
import { errorMessage } from '@/i18n';
import { Button } from '@/theme/components/Button';
import { QrCode } from '@/theme/components/QrCode';
import { Text } from '@/theme/components/Text';
import { Wordmark } from '@/theme/components/Wordmark';
import { useTheme } from '@/theme/useTheme';

/** Small enough to sit beside the name; the full-screen code is the one staff scan. */
const QR_TILE = 92;

/** The member card: the wordmark and the code (a tap opens it full screen), then whose card it is. */
function MemberCard() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { me } = useSession();
  if (!me) return null;

  return (
    <View style={{ gap: theme.spacing.lg, padding: theme.spacing.xl, borderRadius: theme.radius.xl, backgroundColor: theme.colors.primary }}>
      {/* The code sits beside the wordmark so a long name gets the card's full width below. */}
      <View style={styles.memberTop}>
        <Wordmark onPrimary />
        {/* Tapping the code is what people try first; the button below is the labelled control. */}
        <Pressable accessible={false} onPress={() => router.navigate('/qr')} style={({ pressed }) => pressed && styles.pressed}>
          <QrCode testID="my-qr" value={me.user.qr} size={QR_TILE} accessibilityLabel={t('cards.qrLabel')} />
        </Pressable>
      </View>
      <View style={{ gap: theme.spacing.xs }}>
        {me.user.firstName ? (
          <Text variant="heading" color="onPrimary" style={styles.memberName}>
            {me.user.firstName}
          </Text>
        ) : null}
        {me.user.memberCode ? (
          <Text
            variant="bodyStrong"
            color="onPrimary"
            accessibilityLabel={`${t('cards.memberCodeLabel')}: ${spokenDigits(me.user.memberCode)}`}
            style={styles.memberCode}
          >
            {formatMemberCode(me.user.memberCode)}
          </Text>
        ) : null}
        <Text variant="caption" color="onPrimaryMuted">
          {t('cards.qrHint')}
        </Text>
      </View>
    </View>
  );
}

/** Quiet stand-ins with the rough shape of a row, shown only until the first answer. */
function Skeleton() {
  const { t } = useTranslation();
  const theme = useTheme();
  const bar = (width: `${number}%`, height: number) => (
    <View style={{ width, height, borderRadius: theme.radius.sm, backgroundColor: theme.colors.hairline }} />
  );
  return (
    <View accessible accessibilityLabel={t('common.loading')} style={{ gap: theme.spacing.md }}>
      {[0, 1, 2].map((i) => (
        <View
          key={i}
          style={{ gap: theme.spacing.md, padding: theme.spacing.lg, borderRadius: theme.radius.lg, backgroundColor: theme.colors.surface }}
        >
          {bar('60%', 18)}
          {bar('100%', 22)}
          {bar('45%', 14)}
        </View>
      ))}
    </View>
  );
}

function Gap() {
  const theme = useTheme();
  return <View style={{ height: theme.spacing.md }} />;
}

export default function MyCards() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { me, refresh: refreshProfile } = useSession();
  const cards = useShopCards();
  const locale = i18n.language as Locale;
  const { refetch } = cards;
  const [pulling, setPulling] = useState(false);
  const [retrying, setRetrying] = useState(false);

  // The first focus is the mount, which fetches already; later ones bring the list up to date.
  const focusedBefore = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedBefore.current) void refetch();
      focusedBefore.current = true;
    }, [refetch]),
  );

  async function onPull() {
    setPulling(true);
    // The profile too: after a new QR code was made elsewhere, this is how the pass catches up.
    await Promise.allSettled([refetch(), refreshProfile()]);
    setPulling(false);
  }

  const errorCode = cards.error instanceof ApiError ? cards.error.code : 'generic';

  let body: ReactElement | null = null;
  if (cards.isPending && cards.fetchStatus !== 'idle') body = <Skeleton />;
  else if (cards.isError && !cards.data) {
    body = (
      <View style={{ gap: theme.spacing.md }}>
        <Text color="textMuted" accessibilityRole="alert">
          {errorMessage(errorCode)}
        </Text>
        <Button
          variant="quiet"
          label={t('common.retry')}
          loading={retrying}
          onPress={() => {
            setRetrying(true);
            void refetch().finally(() => setRetrying(false));
          }}
        />
      </View>
    );
  } else if (cards.data?.length === 0) {
    body = (
      <View style={{ gap: theme.spacing.sm }}>
        <Text variant="bodyStrong">{t('cards.empty')}</Text>
        <Text color="textMuted">{t('cards.emptyHint')}</Text>
      </View>
    );
  }

  const header = (
    <View style={{ gap: theme.spacing.lg }}>
      <View style={{ gap: 2 }}>
        {me?.user.firstName ? <Text color="textMuted">{t('cards.greeting', { name: me.user.firstName })}</Text> : null}
        <Text variant="title" accessibilityRole="header">
          {t('cards.title')}
        </Text>
      </View>
      <MemberCard />
      <Button variant="inverse" icon="qr" label={t('cards.showQr')} onPress={() => router.navigate('/qr')} />
      {cards.isRefetchError ? (
        <Text variant="caption" color="textMuted" accessibilityRole="alert" accessibilityLiveRegion="polite">
          {t('cards.staleNotice')}
        </Text>
      ) : null}
      {body}
    </View>
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.fill, { backgroundColor: theme.colors.background }]}>
      <FlatList<ShopCardData>
        testID="cards-list"
        data={cards.data ?? []}
        keyExtractor={(card) => card.businessId}
        renderItem={({ item }) => <ShopCard card={item} locale={locale} />}
        ListHeaderComponent={header}
        ListHeaderComponentStyle={{ marginBottom: cards.data?.length ? theme.spacing.md : 0 }}
        ItemSeparatorComponent={Gap}
        contentContainerStyle={{ padding: theme.spacing.xl, paddingTop: theme.spacing.lg }}
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={() => void onPull()}
            tintColor={theme.colors.primaryInk}
            colors={[theme.colors.primary]}
            progressBackgroundColor={theme.colors.surface}
          />
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  memberTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  memberName: { fontSize: 20, lineHeight: 26 },
  memberCode: { fontVariant: ['tabular-nums'], letterSpacing: 2 },
  pressed: { transform: [{ scale: 0.97 }] },
});
