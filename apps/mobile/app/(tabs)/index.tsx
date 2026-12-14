import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { useSession } from '@/auth/session';
import { Button } from '@/theme/components/Button';
import { Screen } from '@/theme/components/Screen';
import { Text } from '@/theme/components/Text';
import { Wordmark } from '@/theme/components/Wordmark';
import { useTheme } from '@/theme/useTheme';

/** Placeholder for the signed-in area; Task 12 replaces it with the tabs. */
export default function HomeScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { me, signOut } = useSession();
  const [leaving, setLeaving] = useState(false);

  return (
    <Screen>
      <Wordmark />
      <View style={[styles.body, { gap: theme.spacing.sm }]}>
        <Text variant="title" accessibilityRole="header">
          {t('home.greeting', { name: me?.user.firstName ?? '' })}
        </Text>
        <Text color="textMuted">{t('home.placeholder')}</Text>
      </View>
      <Button
        variant="quiet"
        label={t('home.logout')}
        loading={leaving}
        onPress={() => {
          setLeaving(true);
          void signOut();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'center' },
});
