import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { errorMessage } from '@/i18n';
import { Button } from '@/theme/components/Button';
import { Text } from '@/theme/components/Text';
import { TextField } from '@/theme/components/TextField';
import { useTheme } from '@/theme/useTheme';
import type { PhoneLookupProblem } from './useScanFlow';

type Props = {
  /** Resolves to what went wrong, or null when the customer was found (the panel then takes over). */
  onLookup: (phone: string) => Promise<PhoneLookupProblem | null>;
  onBack: () => void;
};

/**
 * Finding a customer who cannot show a code, by phone number in any local or international form.
 * The server limits how often one staff member may do this; the wait is said in minutes.
 */
export function PhoneLookup({ onLookup, onBack }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (busy) return;
    if (!phone.trim()) return setError(t('phone.empty'));
    setBusy(true);
    setError(null);
    const problem = await onLookup(phone.trim());
    setBusy(false);
    if (!problem) return;
    if (problem.code === 'unknown_card') setError(t('scan.phone.notFound'));
    else if (problem.code === 'rate_limited') {
      setError(t('scan.phone.rateLimited', { minutes: Math.max(1, Math.ceil((problem.retryAfterSeconds ?? 60) / 60)) }));
    } else setError(errorMessage(problem.code));
  }

  return (
    <View style={{ gap: theme.spacing.xl }}>
      <Text variant="heading" accessibilityRole="header">
        {t('scan.phone.title')}
      </Text>
      <TextField
        label={t('scan.phone.label')}
        value={phone}
        onChangeText={(text) => {
          setPhone(text);
          setError(null);
        }}
        error={error}
        placeholder={t('phone.placeholder')}
        keyboardType="phone-pad"
        inputMode="tel"
        autoComplete="off"
        autoFocus
        returnKeyType="search"
        onSubmitEditing={() => void submit()}
      />
      <View style={{ gap: theme.spacing.md }}>
        <Button label={t('scan.phone.submit')} loading={busy} onPress={() => void submit()} />
        <Button variant="quiet" label={t('scan.phone.back')} onPress={onBack} />
      </View>
    </View>
  );
}
