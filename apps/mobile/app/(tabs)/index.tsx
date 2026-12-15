import type { MyCard } from '@bonusgo/shared';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, RefreshControl, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError } from '@/api/client';
import { useSession } from '@/auth/session';
import { CardRow } from '@/cards/CardRow';
import { useMyCards } from '@/cards/useMyCards';
import { errorMessage } from '@/i18n';
import { Button } from '@/theme/components/Button';
import { QrCode } from '@/theme/components/QrCode';
import { Text } from '@/theme/components/Text';
import { useTheme } from '@/theme/useTheme';

const QR_MAX = 200;

/** The pass at the top: the code staff scan, whose it is, and the way to show it large. */
function QrPass() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { me } = useSession();
  const { width } = useWindowDimensions();
  const size = Math.min(QR_MAX, width - 2 * theme.spacing.xl - 2 * theme.spacing.lg);
  if (!me) return null;

  return (
    <View
      style={[
        styles.pass,
        {
          gap: theme.spacing.lg,
          padding: theme.spacing.lg,
          borderRadius: theme.radius.lg,
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.hairline,
        },
      ]}
    >
      {/* Tapping the code is what people try first; the button below is the labelled control. */}
      <Pressable
        accessible={false}
        onPress={() => router.push('/qr')}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <QrCode testID="my-qr" value={me.user.qr} size={size} accessibilityLabel={t('cards.qrLabel')} />
      </Pressable>
      <View style={[styles.center, { gap: theme.spacing.xs }]}>
        {me.user.firstName ? (
          <Text variant="bodyStrong" style={styles.centerText}>
            {me.user.firstName}
          </Text>
        ) : null}
        <Text variant="caption" color="textMuted" style={styles.centerText}>
          {t('cards.qrHint')}
        </Text>
      </View>
      <View style={styles.stretch}>
        <Button label={t('cards.showQr')} onPress={() => router.push('/qr')} />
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
          style={{
            gap: theme.spacing.md,
            padding: theme.spacing.lg,
            borderRadius: theme.radius.md,
            borderWidth: 1,
            borderColor: theme.colors.hairline,
            backgroundColor: theme.colors.surface,
          }}
        >
          {bar('60%', 18)}
          {bar('85%', 14)}
          {bar('100%', 18)}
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
  const { t } = useTranslation();
  const theme = useTheme();
  const { refresh: refreshProfile } = useSession();
  const cards = useMyCards();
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
    <View style={{ gap: theme.spacing.xl }}>
      <QrPass />
      <View style={{ gap: theme.spacing.sm }}>
        <Text variant="title" accessibilityRole="header">
          {t('cards.title')}
        </Text>
        {cards.isRefetchError ? (
          <Text variant="caption" color="textMuted" accessibilityRole="alert" accessibilityLiveRegion="polite">
            {t('cards.staleNotice')}
          </Text>
        ) : null}
      </View>
      {body}
    </View>
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.fill, { backgroundColor: theme.colors.background }]}>
      <FlatList<MyCard>
        testID="cards-list"
        data={cards.data ?? []}
        keyExtractor={(card) => card.businessId}
        renderItem={({ item }) => <CardRow card={item} />}
        ListHeaderComponent={header}
        ListHeaderComponentStyle={{ marginBottom: cards.data?.length ? theme.spacing.lg : 0 }}
        ItemSeparatorComponent={Gap}
        contentContainerStyle={{ padding: theme.spacing.xl }}
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={() => void onPull()}
            tintColor={theme.colors.primary}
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
  pass: { alignItems: 'center', borderWidth: 1 },
  center: { alignItems: 'center', alignSelf: 'stretch' },
  centerText: { textAlign: 'center' },
  stretch: { alignSelf: 'stretch' },
  pressed: { transform: [{ scale: 0.97 }] },
});
