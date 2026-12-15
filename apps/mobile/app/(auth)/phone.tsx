import { router } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, View } from 'react-native';
import { api, ApiError } from '@/api/client';
import type { AppMode } from '@/api/credentials';
import { errorMessage, i18n, type Locale } from '@/i18n';
import { LanguageSwitch } from '@/i18n/LanguageSwitch';
import { termsUrl } from '@/legal';
import { ArtScreen } from '@/theme/components/ArtScreen';
import { Button } from '@/theme/components/Button';
import { ModeBadge } from '@/theme/components/LoginArt';
import { SegmentedSwitch } from '@/theme/components/SegmentedSwitch';
import { Text } from '@/theme/components/Text';
import { TextField } from '@/theme/components/TextField';
import { Wordmark } from '@/theme/components/Wordmark';
import { useTheme } from '@/theme/useTheme';

type Failure = { message: string; retryAfterSeconds?: number } | null;

export default function PhoneScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const [phone, setPhone] = useState('');
  // Customers and staff sign in here the same way; "Casier" opens the scanner instead of the cards.
  const [mode, setMode] = useState<AppMode>('customer');
  const staff = mode === 'staff';
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const inFlight = useRef(false);
  const field = useRef<ComponentRef<typeof View>>(null);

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
      await api('/auth/request-code', { method: 'POST', body: { phone: typed, locale: i18n.language as Locale } });
      router.push({ pathname: '/code', params: { phone: typed, mode } });
    } catch (error) {
      const e = error instanceof ApiError ? error : new ApiError('generic');
      setFailure({ message: errorMessage(e.code), retryAfterSeconds: e.retryAfterSeconds });
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  const terms = termsUrl();
  return (
    <ArtScreen
      variant={mode}
      scene="login"
      keepInView={field}
      overlay={
        <View style={{ gap: theme.spacing.md }}>
          <View style={[styles.top, { gap: theme.spacing.md }]}>
            <Wordmark onPrimary />
            <LanguageSwitch onArt />
          </View>
          {staff ? <ModeBadge label={t('staff.mode')} /> : null}
        </View>
      }
    >
      <View style={{ gap: theme.spacing.sm }}>
        <Text variant="title" accessibilityRole="header">
          {staff ? t('phone.staff.title') : t('phone.title')}
        </Text>
        <Text color="textMuted">{staff ? t('phone.staff.subtitle') : t('phone.subtitle')}</Text>
      </View>

      <View style={[styles.form, { gap: theme.spacing.lg }]}>
        <SegmentedSwitch<AppMode>
          accessibilityLabel={t('phone.role.label')}
          value={mode}
          onChange={setMode}
          stretch
          selectedTone={staff ? 'inverse' : 'primary'}
          options={[
            { value: 'customer', label: t('phone.role.customer'), accessibilityLabel: t('phone.role.customer'), icon: 'card' },
            { value: 'staff', label: t('phone.role.staff'), accessibilityLabel: t('phone.role.staff'), icon: 'users' },
          ]}
        />

        <View ref={field} style={{ gap: theme.spacing.lg }}>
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

          {/* Staff sign in on the dark button, as the staff art is dark; customers on the green. */}
          <Button
            variant={staff ? 'inverse' : 'primary'}
            label={staff ? t('phone.staff.continue') : t('phone.continue')}
            loading={sending}
            onPress={() => void submit()}
          />
        </View>
        {staff ? (
          <Text variant="caption" color="textMuted" style={styles.center}>
            {t('phone.staff.hint')}
          </Text>
        ) : terms ? (
          <Text variant="caption" color="textMuted" style={styles.center}>
            {t('phone.termsLead')}{' '}
            <Text
              variant="caption"
              color="primaryInk"
              accessibilityRole="link"
              onPress={() => void Linking.openURL(terms).catch(() => undefined)}
              style={styles.link}
            >
              {t('phone.termsLink')}
            </Text>
            .
          </Text>
        ) : null}
      </View>
    </ArtScreen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
  form: { flexGrow: 1, justifyContent: 'flex-end' },
  center: { textAlign: 'center' },
  link: { textDecorationLine: 'underline' },
});
