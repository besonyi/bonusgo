import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { ClientErrorCode } from '@/api/client';
import { errorMessage } from '@/i18n';
import { Button } from '@/theme/components/Button';
import { Text } from '@/theme/components/Text';
import { Wordmark } from '@/theme/components/Wordmark';
import { useTheme } from '@/theme/useTheme';

/**
 * Neutral start screen while the session loads. If loading the profile failed (offline at start),
 * the user stays signed in and gets the reason and a retry button instead of the login screen.
 */
export function Splash({ error, onRetry }: { error?: ClientErrorCode | null; onRetry?: () => Promise<void> }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [retrying, setRetrying] = useState(false);

  return (
    <View style={[styles.fill, { backgroundColor: theme.colors.background, padding: theme.spacing.xl, gap: theme.spacing.xl }]}>
      <Wordmark />
      {error && onRetry ? (
        <View style={[styles.retry, { gap: theme.spacing.lg }]}>
          <Text color="textMuted" style={styles.center} accessibilityRole="alert">
            {errorMessage(error)}
          </Text>
          <Button
            label={t('common.retry')}
            loading={retrying}
            onPress={() => {
              setRetrying(true);
              void onRetry().finally(() => setRetrying(false));
            }}
          />
        </View>
      ) : (
        <ActivityIndicator color={theme.colors.primaryInk} accessibilityLabel={t('common.loading')} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  retry: { alignSelf: 'stretch' },
  center: { textAlign: 'center' },
});
