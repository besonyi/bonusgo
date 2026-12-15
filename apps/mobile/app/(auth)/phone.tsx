import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { api, ApiError } from '@/api/client';
import { errorMessage } from '@/i18n';
import { LanguageSwitch } from '@/i18n/LanguageSwitch';
import { Button } from '@/theme/components/Button';
import { Screen } from '@/theme/components/Screen';
import { Text } from '@/theme/components/Text';
import { TextField } from '@/theme/components/TextField';
import { Wordmark } from '@/theme/components/Wordmark';
import { useTheme } from '@/theme/useTheme';

type Failure = { message: string; retryAfterSeconds?: number } | null;

export default function PhoneScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const [phone, setPhone] = useState('');
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const inFlight = useRef(false);

  async function submit() {
    // The keyboard's "done" and the button can both fire before a re-render disables anything.
    if (inFlight.current) return;
    const typed = phone.trim();
    if (!typed) {
      setFailure({ message: t('phone.empty') });
      return;
    }
    inFlight.current = true;
    setSending(true);
    setFailure(null);
    try {
      await api('/auth/request-code', { method: 'POST', body: { phone: typed } });
      router.push({ pathname: '/code', params: { phone: typed } });
    } catch (error) {
      const e = error instanceof ApiError ? error : new ApiError('generic');
      setFailure({ message: errorMessage(e.code), retryAfterSeconds: e.retryAfterSeconds });
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  return (
    <Screen>
      <View style={[styles.top, { gap: theme.spacing.md }]}>
        <Wordmark />
        <LanguageSwitch />
      </View>

      <View style={[styles.body, { gap: theme.spacing.xl }]}>
        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="title" accessibilityRole="header">
            {t('phone.title')}
          </Text>
          <Text color="textMuted">{t('phone.subtitle')}</Text>
        </View>

        <TextField
          label={t('phone.label')}
          value={phone}
          onChangeText={(text) => {
            setPhone(text);
            if (failure) setFailure(null);
          }}
          placeholder={t('phone.placeholder')}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          returnKeyType="done"
          onSubmitEditing={() => void submit()}
          error={failure?.message}
          note={
            failure?.retryAfterSeconds !== undefined
              ? t('phone.retryAfter', { seconds: failure.retryAfterSeconds })
              : null
          }
        />

        <Button label={t('phone.continue')} loading={sending} onPress={() => void submit()} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
  body: { flex: 1, justifyContent: 'center' },
});
