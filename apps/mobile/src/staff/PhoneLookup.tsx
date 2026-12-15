import { parseMemberCode } from '@bonusgo/shared';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import type { ClientErrorCode } from '@/api/client';
import { errorMessage } from '@/i18n';
import { Button } from '@/theme/components/Button';
import { Icon } from '@/theme/components/Icon';
import { Text } from '@/theme/components/Text';
import { TextField } from '@/theme/components/TextField';
import { fonts, touchTarget } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import type { LookupProblem } from './useScanFlow';

type Props = {
  /** Resolves to what went wrong, or null when the customer was found (the panel then takes over). */
  onLookup: (body: { code: string } | { phone: string }) => Promise<LookupProblem | null>;
  onBack: () => void;
};

const CODE_LENGTH = 6;
const minutesOf = (problem: LookupProblem) => Math.max(1, Math.ceil((problem.retryAfterSeconds ?? 60) / 60));

/** What to say when a lookup finds nobody or is refused. */
function problemText(t: TFunction, problem: LookupProblem, by: 'code' | 'phone'): string {
  const code: ClientErrorCode = problem.code;
  if (code === 'unknown_card') return t(by === 'code' ? 'scan.code.notFound' : 'scan.phone.notFound');
  if (code === 'rate_limited') return t(by === 'code' ? 'scan.code.rateLimited' : 'scan.phone.rateLimited', { minutes: minutesOf(problem) });
  return errorMessage(code);
}

/**
 * Finding a customer who cannot show the QR: first by the six-digit member code printed under it
 * (three boxes, a dash, three boxes), then by phone number as a fallback. The server limits how often
 * one staff member may do either; the wait is said in minutes.
 */
export function CustomerLookup({ onLookup, onBack }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { colors } = theme;
  const [by, setBy] = useState<'code' | 'phone'>('code');
  const [digits, setDigits] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function find(body: { code: string } | { phone: string }) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const problem = await onLookup(body);
    setBusy(false);
    if (problem) setError(problemText(t, problem, 'code' in body ? 'code' : 'phone'));
  }

  function submitCode() {
    const code = parseMemberCode(digits);
    if (!code) return setError(t('scan.code.incomplete'));
    void find({ code });
  }

  function submitPhone() {
    if (!phone.trim()) return setError(t('phone.empty'));
    void find({ phone: phone.trim() });
  }

  const header = (title: string) => (
    <View style={[styles.row, { gap: theme.spacing.md }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('scan.code.back')}
        onPress={onBack}
        style={({ pressed }) => [styles.back, { backgroundColor: pressed ? colors.hairline : colors.surface }]}
      >
        <Icon name="chevronLeft" color={colors.text} />
      </Pressable>
      <Text variant="heading" accessibilityRole="header" style={styles.grow}>
        {title}
      </Text>
    </View>
  );

  if (by === 'phone') {
    return (
      <View style={{ gap: theme.spacing.xl }}>
        {header(t('scan.phone.title'))}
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
          onSubmitEditing={submitPhone}
        />
        <View style={{ gap: theme.spacing.md }}>
          <Button label={t('scan.phone.submit')} loading={busy} onPress={submitPhone} />
          <Button
            variant="quiet"
            label={t('scan.code.open')}
            onPress={() => {
              setBy('code');
              setError(null);
            }}
          />
        </View>
      </View>
    );
  }

  const boxes = Array.from({ length: CODE_LENGTH }, (_, i) => digits[i] ?? '');
  const box = (digit: string, i: number) => (
    <View
      key={i}
      style={[
        styles.box,
        {
          borderRadius: theme.radius.md,
          borderColor: error ? colors.danger : i === Math.min(digits.length, CODE_LENGTH - 1) ? colors.primary : colors.border,
          backgroundColor: colors.surface,
        },
      ]}
    >
      <Text variant="heading" style={styles.digit} maxFontSizeMultiplier={1.3}>
        {digit}
      </Text>
    </View>
  );

  return (
    <View style={{ gap: theme.spacing.xl }}>
      {header(t('scan.code.title'))}
      <View style={{ gap: theme.spacing.md }}>
        <View style={[styles.row, { gap: theme.spacing.sm }]}>
          {boxes.slice(0, 3).map(box)}
          <Text variant="heading" color="textMuted" importantForAccessibility="no" accessibilityElementsHidden>
            -
          </Text>
          {boxes.slice(3).map((digit, i) => box(digit, i + 3))}
          {/* One real field over the boxes: the system number pad, paste ("482-177") and screen readers all work. */}
          <TextInput
            accessibilityLabel={t('scan.code.label')}
            value={digits}
            onChangeText={(text) => {
              setDigits(text.replace(/\D/g, '').slice(0, CODE_LENGTH));
              setError(null);
            }}
            keyboardType="number-pad"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            maxLength={CODE_LENGTH + 1}
            returnKeyType="search"
            onSubmitEditing={submitCode}
            caretHidden
            style={[StyleSheet.absoluteFill, styles.hiddenInput]}
          />
        </View>
        {error ? (
          <Text variant="label" color="danger" accessibilityRole="alert" accessibilityLiveRegion="assertive">
            {error}
          </Text>
        ) : (
          <Text variant="caption" color="textMuted">
            {t('scan.code.hint')}
          </Text>
        )}
      </View>
      <View style={{ gap: theme.spacing.md }}>
        <Button label={t('scan.code.submit')} loading={busy} disabled={digits.length < CODE_LENGTH} onPress={submitCode} />
        <Button
          variant="quiet"
          label={t('scan.phone.open')}
          onPress={() => {
            setBy('phone');
            setError(null);
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  back: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, alignItems: 'center', justifyContent: 'center' },
  box: { flex: 1, minHeight: touchTarget + 12, maxWidth: 56, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  digit: { fontVariant: ['tabular-nums'] },
  // Present for input and focus, invisible: the boxes show what was typed.
  hiddenInput: { opacity: 0.02, color: 'transparent', fontFamily: fonts.medium },
});
