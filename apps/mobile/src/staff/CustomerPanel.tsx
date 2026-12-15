import { LIMITS, type Lookup } from '@bonusgo/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import type { ClientErrorCode } from '@/api/client';
import { errorMessage } from '@/i18n';
import { Button } from '@/theme/components/Button';
import { Icon } from '@/theme/components/Icon';
import { Notice } from '@/theme/components/Notice';
import { StampHoles } from '@/theme/components/StampHoles';
import { Text } from '@/theme/components/Text';
import { touchTarget } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import { isUnsure, type ScanState } from './scanMachine';
import type { ScanFlow } from './useScanFlow';

type Shown = Extract<ScanState, { step: 'customer' | 'submitting' | 'done' }>;

type Props = Pick<ScanFlow, 'pick' | 'stamp' | 'redeem' | 'undo' | 'retry' | 'next' | 'touch' | 'canUndo' | 'willReturn'> & {
  state: Shown;
};

const MORE = Array.from({ length: LIMITS.maxStampsPerScan - 1 }, (_, i) => i + 2);
/** The count is already 64 pt; it grows a little with the system font, not without limit. */
const COUNT_MAX_FONT_SCALE = 1.3;

/** Seconds left of the customer's cooldown, counted down on this phone from the server's answer. */
function useCooldown(lookup: Lookup): number {
  const [timer, setTimer] = useState<{ lookup: Lookup; endsAt: number; left: number } | null>(null);
  useEffect(() => {
    const endsAt = Date.now() + lookup.cooldownSecondsLeft * 1000;
    setTimer({ lookup, endsAt, left: lookup.cooldownSecondsLeft });
    if (lookup.cooldownSecondsLeft <= 0) return;
    const interval = setInterval(() => {
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setTimer({ lookup, endsAt, left });
      if (left === 0) clearInterval(interval);
    }, 1000);
    return () => clearInterval(interval);
  }, [lookup]);
  return timer?.lookup === lookup ? timer.left : lookup.cooldownSecondsLeft;
}

/** The customer's first letter, for the round avatar. */
const initialOf = (name: string) => (Array.from(name.trim())[0] ?? '?').toLocaleUpperCase();

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** What to say about a failed action: first whether anything was recorded, then why or what to do. */
function problemCopy(t: (key: string) => string, error: ClientErrorCode, undoUnsure: boolean): { title: string; body: string } {
  if (error === 'undo_not_allowed' || error === 'undo_conflict') {
    return { title: t('scan.problem.undoRefusedTitle'), body: t(undoUnsure ? 'scan.problem.undoUnsureBody' : 'scan.problem.undoRefusedBody') };
  }
  if (isUnsure(error)) return { title: t('scan.problem.unsureTitle'), body: t('scan.problem.unsureBody') };
  return { title: t('scan.problem.nothingTitle'), body: errorMessage(error) };
}

/**
 * The customer at the till, from the scan to the result: who it is (first name only), the card,
 * and the actions in thumb reach. A recorded action turns the card solid green; a failure is a
 * red-edged notice that starts with whether anything was recorded.
 */
export function CustomerPanel({ state, pick, stamp, redeem, undo, retry, next, touch, canUndo, willReturn }: Props) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { colors } = theme;
  const cooldown = useCooldown(state.lookup);

  const busy = state.step === 'submitting' ? state.action : null;
  // While an action is in flight the screen keeps the shape it was started from.
  const result = state.step === 'done' ? state : state.step === 'submitting' ? state.from : null;
  const error = state.step === 'submitting' ? undefined : state.error;
  const again = state.step === 'submitting' ? (state.isRetry ? state : undefined) : state.retry;
  const picked = state.step === 'done' ? null : state.picked;
  // A business without a stamp programme has no stamp section: no count, holes, chips or stamp button.
  const progress = state.lookup.progress;
  const hasStamps = progress !== null;
  const { stamps, target, readyRewards } = progress ?? { stamps: 0, target: 0, readyRewards: 0 };
  const name = state.lookup.customer.firstName?.trim() || t('scan.customer.noName');

  const recorded = result && !error && result.outcome.kind !== 'undo' ? result.outcome : null;
  const rewardEarned = recorded?.kind === 'stamp' && recorded.rewardEarned && readyRewards > 0;
  const onInk = recorded !== null;
  const headline = !result || error
    ? null
    : result.outcome.kind === 'undo'
      ? t('scan.done.undone')
      : result.outcome.kind === 'redeem'
        ? t('scan.done.redeemed')
        : result.outcome.amount === 1
          ? t('scan.done.stampedOne')
          : t('scan.done.stampedMany', { amount: result.outcome.amount });
  const readyText = readyRewards > 1 ? t('cards.rewardsReady', { count: readyRewards }) : readyRewards === 1 ? t('cards.rewardReady') : null;
  const problem = error ? problemCopy(t, error, state.step === 'done' && state.undoUnsure === true) : null;
  const ink = onInk ? 'onPrimary' : 'text';
  const count = `${stamps}/${target}`;

  const redeemButton = (primary: boolean) =>
    readyRewards > 0 ? (
      <Button
        variant={primary ? 'primary' : 'secondary'}
        label={t('scan.customer.redeem')}
        loading={busy === 'redeem'}
        disabled={busy !== null && busy !== 'redeem'}
        onPress={redeem}
      />
    ) : null;
  const retryButton = again ? (
    <Button
      size="hero"
      label={t('common.retry')}
      loading={busy !== null}
      onPress={retry}
    />
  ) : null;

  let actions;
  if (result) {
    actions = (
      <>
        {retryButton}
        {again ? null : redeemButton(rewardEarned)}
        <Button
          variant={rewardEarned || again ? 'secondary' : 'inverse'}
          label={t('scan.done.next')}
          disabled={busy !== null}
          onPress={next}
        />
        {result.last && canUndo && !again ? (
          <Button
            variant="quiet"
            label={t(result.last.kind === 'stamp' ? 'scan.done.undoStamp' : 'scan.done.undoRedeem')}
            loading={busy === 'undo'}
            disabled={busy !== null && busy !== 'undo'}
            onPress={undo}
          />
        ) : null}
        {willReturn && !busy ? (
          <Text variant="caption" color="textMuted">
            {t('scan.done.autoNext')}
          </Text>
        ) : null}
      </>
    );
  } else {
    const cooling = cooldown > 0;
    const amount = picked ?? 1;
    actions = (
      <>
        {cooling && !again ? (
          <Notice tone="neutral" title={t('scan.customer.cooldown', { time: clock(cooldown) })} />
        ) : null}
        {again ? null : redeemButton(cooling)}
        {again ? (
          retryButton
        ) : hasStamps ? (
          <>
            <View accessibilityRole="radiogroup" accessibilityLabel={t('scan.customer.more')} style={[styles.chips, { gap: theme.spacing.sm }]}>
              {MORE.map((n) => {
                const selected = picked === n;
                const off = cooling || busy !== null;
                return (
                  <Pressable
                    key={n}
                    accessibilityRole="radio"
                    accessibilityLabel={`+${n}`}
                    accessibilityState={{ checked: selected, disabled: off }}
                    disabled={off}
                    onPress={() => pick(n)}
                    style={({ pressed }) => [
                      styles.chip,
                      {
                        borderRadius: theme.radius.md,
                        borderColor: off && !selected ? colors.disabled : selected ? colors.inverse : colors.hairline,
                        backgroundColor: selected ? colors.inverse : off ? colors.disabled : pressed ? colors.hairline : colors.surface,
                      },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text variant="heading" color={off && !selected ? 'onDisabled' : selected ? 'onInverse' : 'text'} style={styles.digits}>
                      {`+${n}`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Button
              size="hero"
              testID="stamp-button"
              label={picked ? t('scan.customer.confirm', { amount }) : '+1'}
              accessibilityHint={t('scan.customer.stampHint')}
              loading={busy === 'stamp'}
              disabled={cooling || (busy !== null && busy !== 'stamp')}
              onPress={() => stamp(amount)}
            />
          </>
        ) : null}
        <Button variant="quiet" label={t('scan.customer.another')} disabled={busy !== null} onPress={next} />
      </>
    );
  }

  return (
    <View style={[styles.fill, { gap: theme.spacing.xl }]} onTouchStart={result ? touch : undefined}>
      <View style={{ gap: theme.spacing.lg }}>
        {problem ? <Notice title={problem.title} body={problem.body} /> : null}
        <View
          testID="customer-card"
          accessible
          accessibilityLiveRegion={result ? 'assertive' : 'polite'}
          accessibilityLabel={[headline, hasStamps ? t('scan.customer.progressLabel', { name, stamps, target }) : name, readyText].filter(Boolean).join('. ')}
          style={{
            gap: theme.spacing.md,
            padding: theme.spacing.xl,
            borderRadius: theme.radius.xl,
            backgroundColor: onInk ? colors.primary : colors.surface,
          }}
        >
          {headline ? (
            <View style={[styles.headline, { gap: theme.spacing.md }]}>
              {onInk ? (
                <View style={[styles.mark, { backgroundColor: colors.onPrimary }]}>
                  <Icon name="check" color={colors.primary} size={22} />
                </View>
              ) : null}
              <Text variant="heading" color={ink} style={styles.grow}>
                {headline}
              </Text>
            </View>
          ) : null}
          <View>
            <View style={[styles.who, { gap: theme.spacing.md }]}>
              {headline ? null : (
                <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]}>
                  <Text variant="heading" color="primaryInk" maxFontSizeMultiplier={1.3}>
                    {initialOf(name)}
                  </Text>
                </View>
              )}
              <Text variant={headline ? 'bodyStrong' : 'heading'} color={ink} style={styles.grow}>
                {name}
              </Text>
            </View>
            {!hasStamps ? null : rewardEarned ? (
              // A full card: what the customer has won is the news, not the empty next card.
              <Text variant="title" color={ink}>
                {t('scan.done.rewardEarned')}
              </Text>
            ) : (
              <Text variant="count" color={onInk ? ink : 'primaryInk'} maxFontSizeMultiplier={COUNT_MAX_FONT_SCALE}>
                {count}
              </Text>
            )}
          </View>
          {rewardEarned ? (
            <Text variant="label" color={ink} style={styles.digits}>
              {count}
            </Text>
          ) : null}
          {hasStamps ? <StampHoles total={target} filled={stamps} size="large" ready={readyRewards > 0} onInk={onInk} /> : null}
          {readyText && !(rewardEarned && readyRewards === 1) ? (
            <View
              style={[
                styles.ready,
                {
                  borderRadius: theme.radius.pill,
                  paddingHorizontal: theme.spacing.md,
                  backgroundColor: colors.accent,
                },
              ]}
            >
              <Text variant="label" color="onAccent">
                {readyText}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={{ gap: theme.spacing.md }}>
        {actions}
        {state.step === 'submitting' && state.slow ? (
          <Text variant="caption" color="textMuted" accessibilityLiveRegion="polite">
            {t('scan.customer.slow')}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flexGrow: 1, justifyContent: 'space-between' },
  headline: { flexDirection: 'row', alignItems: 'center' },
  who: { flexDirection: 'row', alignItems: 'center' },
  avatar: { minWidth: 52, minHeight: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  mark: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1 },
  chips: { flexDirection: 'row' },
  chip: { flex: 1, minHeight: touchTarget + 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  digits: { fontVariant: ['tabular-nums'] },
  ready: { alignSelf: 'flex-start', paddingVertical: 6 },
  pressed: { transform: [{ scale: 0.96 }] },
});
