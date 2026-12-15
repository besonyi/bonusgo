import type { MeResponse, UpdateProfileBody } from '@bonusgo/shared';
import { useRef, useState, type ComponentRef } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { api, ApiError } from '@/api/client';
import { parseBirthday, type BirthdayFields } from '@/auth/birthday';
import { useSession } from '@/auth/session';
import { errorMessage } from '@/i18n';
import { ArtScreen } from '@/theme/components/ArtScreen';
import { Button } from '@/theme/components/Button';
import { ModeBadge } from '@/theme/components/LoginArt';
import { Text } from '@/theme/components/Text';
import { TextField } from '@/theme/components/TextField';
import { Wordmark } from '@/theme/components/Wordmark';
import { useTheme } from '@/theme/useTheme';

type Errors = { firstName?: string; birthday?: string; submit?: string };

export default function NameScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { refresh, mode } = useSession();
  const firstField = useRef<ComponentRef<typeof View>>(null);
  const [firstName, setFirstName] = useState('');
  const [birthday, setBirthday] = useState<BirthdayFields>({ day: '', month: '', year: '' });
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);

  const setPart = (part: keyof BirthdayFields) => (text: string) => {
    setBirthday((b) => ({ ...b, [part]: text.replace(/\D/g, '') }));
    if (errors.birthday) setErrors((e) => ({ ...e, birthday: undefined }));
  };

  async function save() {
    const name = firstName.trim();
    const parsed = parseBirthday(birthday);
    const found: Errors = {
      firstName: name ? undefined : t('name.firstNameRequired'),
      birthday: parsed.ok ? undefined : t('name.birthdayInvalid'),
    };
    setErrors(found);
    if (found.firstName || found.birthday || !parsed.ok) return;

    const body: UpdateProfileBody = { firstName: name };
    if (parsed.value) body.birthday = parsed.value;
    setSaving(true);
    try {
      await api<MeResponse>('/me', { method: 'PATCH', body });
      // The session sees the name and the navigator moves on to the signed-in area.
      await refresh();
    } catch (e) {
      setErrors({ submit: errorMessage(e instanceof ApiError ? e.code : 'generic') });
      setSaving(false);
    }
  }

  return (
    <ArtScreen
      variant={mode}
      scene="name"
      keepInView={firstField}
      overlay={
        <View style={[styles.overlay, { gap: theme.spacing.md }]}>
          <Wordmark onPrimary />
          {mode === 'staff' ? <ModeBadge label={t('staff.mode')} /> : null}
        </View>
      }
    >
      <View style={[styles.body, { gap: theme.spacing.xl }]}>
        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="title" accessibilityRole="header">
            {t('name.title')}
          </Text>
          <Text color="textMuted">{t('name.subtitle')}</Text>
        </View>

        <View ref={firstField}>
          <TextField
            label={t('name.firstName')}
            value={firstName}
            onChangeText={(text) => {
              setFirstName(text);
              if (errors.firstName) setErrors((e) => ({ ...e, firstName: undefined }));
            }}
            textContentType="givenName"
            autoComplete="given-name"
            autoCapitalize="words"
            maxLength={40}
            error={errors.firstName}
          />
        </View>

        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="label" accessibilityRole="text">
            {t('name.birthday')}
          </Text>
          <View style={[styles.dateRow, { gap: theme.spacing.md }]}>
            <View style={styles.dayMonth}>
              <TextField label={t('name.day')} value={birthday.day} onChangeText={setPart('day')} keyboardType="number-pad" maxLength={2} autoComplete="birthdate-day" />
            </View>
            <View style={styles.dayMonth}>
              <TextField label={t('name.month')} value={birthday.month} onChangeText={setPart('month')} keyboardType="number-pad" maxLength={2} autoComplete="birthdate-month" />
            </View>
            <View style={styles.year}>
              <TextField label={t('name.year')} value={birthday.year} onChangeText={setPart('year')} keyboardType="number-pad" maxLength={4} autoComplete="birthdate-year" />
            </View>
          </View>
          {errors.birthday ? (
            <Text variant="caption" color="danger" accessibilityRole="alert" accessibilityLiveRegion="polite">
              {errors.birthday}
            </Text>
          ) : null}
        </View>

        <View style={{ gap: theme.spacing.md }}>
          <Button label={t('name.save')} loading={saving} onPress={() => void save()} />
          {errors.submit ? (
            <Text variant="caption" color="danger" accessibilityRole="alert" accessibilityLiveRegion="polite">
              {errors.submit}
            </Text>
          ) : null}
        </View>
      </View>
    </ArtScreen>
  );
}

const styles = StyleSheet.create({
  overlay: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
  body: { flexGrow: 1 },
  dateRow: { flexDirection: 'row', flexWrap: 'wrap' },
  dayMonth: { flexGrow: 1, flexBasis: 72 },
  year: { flexGrow: 1.5, flexBasis: 96 },
});
