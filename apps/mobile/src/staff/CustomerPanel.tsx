import { formatMdl, LIMITS, type Locale, type Lookup } from '@bonusgo/shared';
import type { TFunction } from 'i18next';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { ClientErrorCode } from '@/api/client';
import { errorMessage } from '@/i18n';
import { Button } from '@/theme/components/Button';
import { Icon } from '@/theme/components/Icon';
import { Notice } from '@/theme/components/Notice';
import { StampHoles } from '@/theme/components/StampHoles';
import { Text } from '@/theme/components/Text';
import { touchTarget } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import { BillKeypad } from './BillKeypad';
import { isUnsure, previewVisit, stampsFor, takesBill, type Outcome, type ScanState } from './scanMachine';
import type { ScanFlow } from './useScanFlow';

type Shown = Extract<ScanState, { step: 'customer' | 'submitting' | 'done' }>;
type Editing = Extract<ScanState, { step: 'customer' | 'submitting' }>;

type Props = Pick<
  ScanFlow,
  | 'pick'
  | 'keypad'
  | 'billKey'
  | 'billClear'
  | 'togglePoints'
  | 'visit'
  | 'redeem'
  | 'undo'
  | 'retry'
  | 'next'
  | 'touch'
  | 'canUndo'
  | 'willReturn'
  | 'maxBillMinor'
  | 'stampPer'
> & { state: Shown };

/** Below this window height the keypad step uses its compact size. */
const SHORT_SCREEN = 700;
/** The big figures grow a little with the system font, not without limit. */
const FIGURE_MAX_FONT_SCALE = 1.3;

/** What every step shows around its own content: the failure notice on top, "still trying" at the bottom. */
const Chrome = createContext<{ head: ReactNode; foot: ReactNode }>({ head: null, foot: null });

/**
 * A step's two halves: what to read scrolls; what to tap (the keypad, the confirm, "scan next") stays
 * at the bottom in thumb reach, so on a small phone the one confirmation is never below the fold.
 */
function Split({ children }: { children: [ReactNode, ReactNode] }) {
  const { head, foot } = useContext(Chrome);
  const theme = useTheme();
  const [top, bottom] = children;
  return (
    <>
      <ScrollView style={styles.fill} contentContainerStyle={{ padding: theme.spacing.xl, gap: theme.spacing.xl }} keyboardShouldPersistTaps="handled">
        {head}
        {top}
      </ScrollView>
      <View style={{ paddingHorizontal: theme.spacing.xl, paddingTop: theme.spacing.md, paddingBottom: theme.spacing.xl, gap: theme.spacing.md }}>
        {bottom}
        {foot}
      </View>
    </>
  );
}

/** Seconds left per kind: `stamps` before stamps may be given again, `bill` before a bill may be recorded again. */
type Cooldowns = { stamps: number; bill: number };

const cooldownsOf = (lookup: Lookup): Cooldowns => ({ stamps: lookup.cooldownSecondsLeft, bill: lookup.billCooldownSecondsLeft });

/** The customer's cooldowns, counted down on this phone from the server's answer. */
function useCooldowns(lookup: Lookup): Cooldowns {
  const [timer, setTimer] = useState<{ lookup: Lookup; left: Cooldowns } | null>(null);
  useEffect(() => {
    const start = Date.now();
    const from = cooldownsOf(lookup);
    setTimer({ lookup, left: from });
    if (from.stamps <= 0 && from.bill <= 0) return;
    const count = (seconds: number) => Math.max(0, Math.ceil((start + seconds * 1000 - Date.now()) / 1000));
    const interval = setInterval(() => {
      const left = { stamps: count(from.stamps), bill: count(from.bill) };
      setTimer({ lookup, left });
      if (left.stamps === 0 && left.bill === 0) clearInterval(interval);
    }, 1000);
    return () => clearInterval(interval);
  }, [lookup]);
  return timer?.lookup === lookup ? timer.left : cooldownsOf(lookup);
}

/** The customer's first letter, for the round avatar. */
const initialOf = (name: string) => (Array.from(name.trim())[0] ?? '?').toLocaleUpperCase();

/**
 * The quiet note on what is cooling (I1): stamps and the bill each have their own wait. Stamps are
 * said with the stamp wording; a bill neutrally. When everything on offer waits, one neutral note.
 * On the keypad step the bill is what counts; cooling stamps only mean the bill goes without a stamp.
 */
function coolingText(t: TFunction, lookup: Lookup, keypad: boolean, left: Cooldowns): string | null {
  const stampsOffered = lookup.summary.stamps?.enabled === true;
  const billOffered = takesBill(lookup);
  const stamps = stampsOffered && left.stamps > 0;
  const bill = billOffered && left.bill > 0;
  if (keypad) {
    if (bill) return t('scan.customer.cooldownBill', { time: clock(left.bill) });
    return stamps ? t('scan.bill.stampCooling', { time: clock(left.stamps) }) : null;
  }
  if (stamps && bill) return t('scan.customer.cooldownAny', { time: clock(Math.max(left.stamps, left.bill)) });
  if (stamps) return t('scan.customer.cooldown', { time: clock(left.stamps) });
  if (bill) return t(stampsOffered ? 'scan.customer.cooldownBill' : 'scan.customer.cooldownAny', { time: clock(left.bill) });
  return null;
}

/**
 * The red notice for a server cooldown refusal, or null once its countdown has reached 0 (T8): it
 * never reads "0:00" above an enabled confirm. A stamps refusal on the keypad has no countdown to
 * wait for: the stamps were set to 0 and the bill can be confirmed again.
 */
function refusalText(t: TFunction, state: Shown, left: Cooldowns): string | null {
  if (state.step !== 'customer') return null;
  if (state.refused === 'bill') return left.bill > 0 ? t('scan.customer.cooldownBill', { time: clock(left.bill) }) : null;
  if (state.keypad) return t('scan.problem.cooldownStamps');
  return left.stamps > 0 ? t('scan.customer.cooldown', { time: clock(left.stamps) }) : null;
}

/** A cooldown refusal still on screen: the quiet note on the same wait is then left out. */
const refusalShown = (t: TFunction, state: Shown, left: Cooldowns) =>
  state.step === 'customer' && state.error === 'cooldown' && refusalText(t, state, left) !== null;

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** The keypad text as it reads on the till: lei grouped by thousands ("4 500,5"), "0" when empty. */
function shownBill(text: string): string {
  if (!text) return '0';
  const [lei = '', bani] = text.split(',');
  const grouped = lei.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return bani === undefined ? grouped : `${grouped},${bani}`;
}

/** What to say about a failed action: first whether anything was recorded, then why or what to do. */
function problemCopy(
  t: TFunction,
  locale: Locale,
  state: Shown,
  error: ClientErrorCode,
  maxBillMinor: number,
  left: Cooldowns,
): { title: string; body: string } | null {
  if (error === 'undo_not_allowed' || error === 'undo_conflict') {
    const unsure = state.step === 'done' && state.undoUnsure === true;
    return { title: t('scan.problem.undoRefusedTitle'), body: t(unsure ? 'scan.problem.undoUnsureBody' : 'scan.problem.undoRefusedBody') };
  }
  if (isUnsure(error)) return { title: t('scan.problem.unsureTitle'), body: t('scan.problem.unsureBody') };
  const nothing = t('scan.problem.nothingTitle');
  if (error === 'cooldown') {
    const body = refusalText(t, state, left);
    return body ? { title: nothing, body } : null;
  }
  if (error === 'program_off') return { title: nothing, body: t('scan.problem.programOff') };
  if (error === 'not_enough_points') return { title: nothing, body: t('scan.problem.notEnoughPoints') };
  if (error === 'bill_too_high') {
    const ceiling = (state.step === 'done' ? undefined : state.ceilingMinor) ?? maxBillMinor;
    return { title: nothing, body: t('scan.problem.billTooHigh', { max: formatMdl(ceiling, locale) }) };
  }
  return { title: nothing, body: errorMessage(error) };
}

/** A label and a figure on one line, wrapping under each other when the words are long. */
function Line({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'primaryInk' | 'textMuted' }) {
  const theme = useTheme();
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={[styles.line, { columnGap: theme.spacing.md }]}>
      <Text variant={strong ? 'bodyStrong' : 'label'} color={tone ?? (strong ? 'text' : 'textMuted')} style={styles.lineLabel}>
        {label}
      </Text>
      <Text variant={strong ? 'heading' : 'bodyStrong'} color={tone ?? 'text'} style={styles.digits}>
        {value}
      </Text>
    </View>
  );
}

/** Who is at the till: the first name and the last digits of the phone, to check against the person. */
function Who({ lookup, compact }: { lookup: Lookup; compact?: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const name = lookup.customer.firstName?.trim() || t('scan.customer.noName');
  return (
    <View style={[styles.row, { gap: theme.spacing.md }]}>
      {compact ? null : (
        <View style={[styles.avatar, { backgroundColor: theme.colors.surface }]}>
          <Text variant="heading" color="primaryInk" maxFontSizeMultiplier={FIGURE_MAX_FONT_SCALE}>
            {initialOf(name)}
          </Text>
        </View>
      )}
      <View style={styles.grow}>
        <Text variant={compact ? 'bodyStrong' : 'heading'}>{name}</Text>
        <Text variant="caption" color="textMuted" accessibilityLabel={t('scan.customer.phoneTail', { tail: lookup.customer.phoneTail })} style={styles.digits}>
          {`••• ${lookup.customer.phoneTail}`}
        </Text>
      </View>
    </View>
  );
}

/**
 * −1+ for the stamps of this visit. "Per visit" starts at 1 as a correction; "per item" counts what was bought.
 * `min` is 0 on the bill step (a second purchase the same day earns no stamp), 1 for a stamp-only visit.
 */
function Stepper({ value, onChange, label, disabled, min = 1 }: { value: number; onChange: (n: number) => void; label: string; disabled: boolean; min?: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { colors } = theme;
  const step = (delta: number, name: string, icon: 'minus' | 'plus') => {
    const next = value + delta;
    const off = disabled || next < min || next > LIMITS.maxStampsPerScan;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={name}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => onChange(next)}
        style={({ pressed }) => [styles.stepKey, { borderRadius: theme.radius.md }, pressed && { backgroundColor: colors.hairline }]}
      >
        <Icon name={icon} color={off ? colors.disabled : colors.text} />
      </Pressable>
    );
  };
  return (
    <View style={[styles.line, { columnGap: theme.spacing.md }]}>
      <Text variant="label" color="textMuted" style={styles.lineLabel}>
        {label}
      </Text>
      <View
        accessible={false}
        style={[styles.row, styles.stepper, { borderRadius: theme.radius.md, borderColor: colors.border, backgroundColor: colors.surface }]}
      >
        {step(-1, t('scan.customer.fewer'), 'minus')}
        <Text variant="heading" testID="stamp-count" accessibilityLabel={`${label}: ${value}`} style={[styles.digits, styles.stepValue]}>
          {value}
        </Text>
        {step(1, t('scan.customer.more'), 'plus')}
      </View>
    </View>
  );
}

/** The parts of the customer's card the business runs: stamps, points, discount. */
function Holdings({ lookup, onInk, children }: { lookup: Lookup; onInk?: boolean; children?: React.ReactNode }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language as Locale;
  const theme = useTheme();
  const { progress } = lookup;
  const { points, discount } = lookup.summary;
  const name = lookup.customer.firstName?.trim() || t('scan.customer.noName');
  const readyRewards = progress?.readyRewards ?? 0;
  const readyText = readyRewards > 1 ? t('cards.rewardsReady', { count: readyRewards }) : readyRewards === 1 ? t('cards.rewardReady') : null;
  const discountText = !discount
    ? null
    : discount.percent > 0
      ? t('scan.customer.discountNow', { percent: discount.percent })
      : discount.nextLevel
        ? t('scan.customer.discountNone', { spent: formatMdl(discount.spentMinor, locale), next: formatMdl(discount.nextLevel.spendMinor, locale) })
        : null;
  const empty = !progress && !points && !discountText;
  if (empty && !children) return null;
  return (
    <View
      testID="customer-card"
      style={{ gap: theme.spacing.md, padding: theme.spacing.xl, borderRadius: theme.radius.xl, backgroundColor: theme.colors.surface }}
    >
      {progress ? (
        <View
          accessible
          accessibilityLabel={[t('scan.customer.progressLabel', { name, stamps: progress.stamps, target: progress.target }), readyText].filter(Boolean).join('. ')}
          style={{ gap: theme.spacing.md }}
        >
          <View style={[styles.line, { columnGap: theme.spacing.md }]}>
            <Text variant="label" color="textMuted" style={styles.lineLabel}>
              {t('scan.customer.stampsLabel')}
            </Text>
            <Text variant="title" color="primaryInk" style={styles.digits} maxFontSizeMultiplier={FIGURE_MAX_FONT_SCALE}>
              {`${progress.stamps}/${progress.target}`}
            </Text>
          </View>
          <StampHoles total={progress.target} filled={progress.stamps} size="large" ready={readyRewards > 0} onInk={onInk} />
          {readyText ? (
            <View style={[styles.ready, { borderRadius: theme.radius.pill, paddingHorizontal: theme.spacing.md, backgroundColor: theme.colors.accent }]}>
              <Text variant="label" color="onAccent">
                {readyText}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
      {children}
      {points || discountText ? (
        <View style={{ gap: theme.spacing.sm, borderTopWidth: progress || children ? StyleSheet.hairlineWidth : 0, borderColor: theme.colors.hairline, paddingTop: progress || children ? theme.spacing.md : 0 }}>
          {points ? <Line label={t('scan.customer.points')} value={t('shopCard.points', { count: points.balance })} /> : null}
          {discountText ? <Line label={t('scan.customer.discount')} value={discountText} /> : null}
        </View>
      ) : null}
    </View>
  );
}

/** The customer and the two ways to record a visit: a stamp in one tap, or a bill amount. */
function CustomerStep({ state, pick, keypad, visit, redeem, retry, next, stampPer }: Props & { state: Editing }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const left = useCooldowns(state.lookup);
  const busy = state.step === 'submitting' ? state.action : null;
  const again = state.step === 'submitting' ? (state.isRetry ? state : undefined) : state.retry;
  const stampsOn = state.lookup.summary.stamps?.enabled === true;
  const bill = takesBill(state.lookup);
  const stamps = stampsFor(state.lookup, state.picked);
  const readyRewards = state.lookup.progress?.readyRewards ?? 0;
  // Each kind waits on its own (I1): right after a stamp the bill can still be typed.
  const stampCooling = left.stamps > 0;
  const billCooling = left.bill > 0;
  // A server cooldown refusal is already the red notice on top, with the same countdown.
  const note = refusalShown(t, state, left) ? null : coolingText(t, state.lookup, false, left);

  return (
    <Split>
      <View style={{ gap: theme.spacing.lg }}>
        <Who lookup={state.lookup} />
        <Holdings lookup={state.lookup}>
          {stampsOn && !again ? (
            <Stepper
              value={stamps}
              onChange={pick}
              label={t(stampPer === 'item' ? 'scan.customer.itemsLabel' : 'scan.customer.thisVisit')}
              disabled={stampCooling || busy !== null}
            />
          ) : null}
        </Holdings>
      </View>
      <View style={{ gap: theme.spacing.md }}>
        {note && !again ? <Notice tone="neutral" title={note} /> : null}
        {again ? (
          <Button size="hero" label={t('common.retry')} loading={busy !== null} onPress={retry} />
        ) : (
          <>
            {readyRewards > 0 ? (
              <Button
                variant={stampCooling || !stampsOn ? 'primary' : 'secondary'}
                label={t('scan.customer.redeem')}
                loading={busy === 'redeem'}
                disabled={busy !== null && busy !== 'redeem'}
                onPress={redeem}
              />
            ) : null}
            {stampsOn ? (
              <Button
                size="hero"
                testID="stamp-button"
                label={stamps === 1 ? t('scan.customer.stamp') : t('scan.customer.stampMany', { count: stamps })}
                loading={busy === 'visit'}
                disabled={stampCooling || (busy !== null && busy !== 'visit')}
                onPress={visit}
              />
            ) : null}
            {bill ? (
              <Button
                variant={stampsOn && !stampCooling ? 'secondary' : 'primary'}
                size={stampsOn ? 'default' : 'hero'}
                testID="bill-button"
                label={t('scan.customer.bill')}
                disabled={billCooling || busy !== null}
                onPress={() => keypad(true, stampCooling)}
              />
            ) : null}
          </>
        )}
        <Button variant="quiet" label={t('scan.customer.another')} disabled={busy !== null} onPress={next} />
      </View>
    </Split>
  );
}

/** The bill amount: typed on the keypad, with the discount, points and amount to collect worked out live. One tap records it. */
function AmountStep({ state, keypad, pick, billKey, billClear, togglePoints, visit, retry, maxBillMinor, stampPer }: Props & { state: Editing }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language as Locale;
  const theme = useTheme();
  const { colors } = theme;
  const left = useCooldowns(state.lookup);
  const busy = state.step === 'submitting' ? state.action : null;
  const again = state.step === 'submitting' ? (state.isRetry ? state : undefined) : state.retry;
  const frozen = busy !== null || again !== undefined;
  const stampCooling = left.stamps > 0;
  const billCooling = left.bill > 0;
  const note = refusalShown(t, state, left) ? null : coolingText(t, state.lookup, true, left);
  const preview = previewVisit(state.lookup, state.bill, state.usePoints);
  const balance = state.lookup.summary.points?.balance ?? 0;
  const stamps = stampsFor(state.lookup, state.picked);
  // After a server `bill_too_high` its ceiling counts, not the cached programmes'.
  const ceiling = state.ceilingMinor ?? maxBillMinor;
  const over = preview.billMinor !== null && preview.billMinor > ceiling;
  const stampsOn = state.lookup.summary.stamps?.enabled === true;
  const mdl = (minor: number) => formatMdl(minor, locale);
  const name = state.lookup.customer.firstName?.trim() || t('scan.customer.noName');
  const pointsOffered = preview.billMinor === null ? balance : preview.pointsCap;
  // A short phone keeps the amount, the keypad and the confirm on screen together: smaller keys, a plain-size confirm.
  const short = useWindowDimensions().height < SHORT_SCREEN;
  const earns = [
    stamps > 0 ? t('scan.bill.earnStamps', { count: stamps }) : null,
    preview.pointsEarned > 0 ? `+${t('shopCard.points', { count: preview.pointsEarned })}` : null,
  ].filter(Boolean);

  return (
    <Split>
      <View style={{ gap: theme.spacing.md }}>
        <View style={[styles.row, { gap: theme.spacing.md }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('scan.bill.back')}
            disabled={busy !== null}
            onPress={() => keypad(false)}
            style={({ pressed }) => [styles.back, { backgroundColor: pressed ? colors.hairline : colors.surface }]}
          >
            <Icon name="chevronLeft" color={colors.text} />
          </Pressable>
          <Text variant="heading" accessibilityRole="header" style={styles.grow}>
            {t('scan.bill.title')}
          </Text>
          <Text variant="label" color="textMuted" style={styles.name}>
            {name}
          </Text>
        </View>

        {stampsOn ? (
          <View style={{ paddingHorizontal: theme.spacing.lg, paddingVertical: theme.spacing.sm, borderRadius: theme.radius.lg, backgroundColor: colors.surface }}>
            <Stepper
              value={stamps}
              onChange={pick}
              min={0}
              label={t(stampPer === 'item' ? 'scan.customer.itemsLabel' : 'scan.customer.thisVisit')}
              disabled={frozen || stampCooling}
            />
          </View>
        ) : null}

        {preview.billMinor !== null && !over ? (
          <View style={{ gap: theme.spacing.xs, padding: theme.spacing.lg, borderRadius: theme.radius.lg, backgroundColor: colors.surface }}>
            {preview.discountMinor > 0 ? (
              <Line label={t('scan.bill.discount', { percent: preview.discountPercent })} value={`−${mdl(preview.discountMinor)}`} tone="primaryInk" />
            ) : null}
            {preview.pointsUsed > 0 ? <Line label={t('scan.bill.pointsUsed')} value={`−${mdl(preview.pointsUsed * LIMITS.minorPerPoint)}`} tone="primaryInk" /> : null}
            <Line label={t('scan.bill.pay')} value={mdl(preview.payMinor)} strong />
          </View>
        ) : null}
        {earns.length > 0 && preview.billMinor !== null && !over ? (
          <Text variant="label" style={styles.center}>
            {t('scan.bill.earns', { what: earns.join(t('scan.bill.and')) })}
          </Text>
        ) : null}
        {over ? (
          <Notice title={t('scan.bill.overCeiling', { max: mdl(ceiling) })} />
        ) : (
          <Text variant="caption" color="textMuted">
            {t('scan.bill.ceiling', { max: mdl(ceiling) })}
          </Text>
        )}

        {balance > 0 ? (
          <Pressable
            accessibilityRole="switch"
            accessibilityLabel={t('scan.bill.usePoints', { count: pointsOffered })}
            accessibilityHint={t('scan.bill.pointsHas', { points: t('shopCard.points', { count: balance }) })}
            accessibilityState={{ checked: state.usePoints, disabled: frozen || (preview.billMinor !== null && pointsOffered === 0) }}
            disabled={frozen || (preview.billMinor !== null && pointsOffered === 0)}
            onPress={togglePoints}
            style={({ pressed }) => [
              styles.toggle,
              {
                gap: theme.spacing.md,
                padding: theme.spacing.md,
                borderRadius: theme.radius.lg,
                borderWidth: 2,
                borderColor: state.usePoints ? colors.primary : colors.border,
                backgroundColor: pressed ? colors.hairline : colors.surface,
              },
            ]}
          >
            <View
              style={[
                styles.box,
                { borderRadius: 6, borderColor: state.usePoints ? colors.primary : colors.border, backgroundColor: state.usePoints ? colors.primary : 'transparent' },
              ]}
            >
              {state.usePoints ? <Icon name="check" color={colors.onPrimary} size={16} /> : null}
            </View>
            <View style={styles.grow}>
              <Text variant="bodyStrong" color={state.usePoints ? 'primaryInk' : 'text'}>
                {t('scan.bill.usePoints', { count: pointsOffered })}
              </Text>
              <Text variant="caption" color="textMuted">
                {t('scan.bill.pointsHas', { points: t('shopCard.points', { count: balance }) })}
              </Text>
            </View>
          </Pressable>
        ) : null}
      </View>

      <View style={{ gap: theme.spacing.md }}>
        <View
          style={{
            gap: theme.spacing.sm,
            paddingHorizontal: theme.spacing.lg,
            paddingVertical: short ? theme.spacing.sm : theme.spacing.md,
            borderRadius: theme.radius.lg,
            borderWidth: 2,
            borderColor: over ? colors.danger : colors.primary,
            backgroundColor: colors.surface,
          }}
        >
          <View
            accessible
            accessibilityLiveRegion="polite"
            accessibilityLabel={`${t('scan.bill.amount')}: ${preview.billMinor === null ? '0 MDL' : mdl(preview.billMinor)}`}
            style={[styles.line, { columnGap: theme.spacing.md }]}
          >
            <Text variant="label" color="textMuted" style={styles.lineLabel}>
              {t('scan.bill.amount')}
            </Text>
            <Text testID="bill-amount" variant="title" color={state.bill ? 'text' : 'textMuted'} style={styles.digits} maxFontSizeMultiplier={FIGURE_MAX_FONT_SCALE}>
              {`${shownBill(state.bill)} MDL`}
            </Text>
          </View>
        </View>
        <BillKeypad onKey={billKey} onClear={billClear} disabled={frozen} compact={short} />
        {note ? <Notice tone="neutral" title={note} /> : null}
        {again ? (
          <Button size={short ? 'default' : 'hero'} label={t('common.retry')} loading={busy !== null} onPress={retry} />
        ) : (
          <Button
            size={short ? 'default' : 'hero'}
            testID="bill-confirm"
            label={preview.billMinor === null || over ? t('scan.bill.confirmEmpty') : t('scan.bill.confirm', { amount: mdl(preview.payMinor) })}
            loading={busy === 'visit'}
            // Stamps still cooling with stamps picked would be refused: the stepper is held at 0 then.
            disabled={preview.billMinor === null || over || billCooling || (stampCooling && stamps > 0) || (busy !== null && busy !== 'visit')}
            onPress={visit}
          />
        )}
      </View>
    </Split>
  );
}

/** The receipt lines of a recorded purchase, the amount to collect the largest. */
function ReceiptCard({ outcome, lookup }: { outcome: Extract<Outcome, { kind: 'visit' }>; lookup: Lookup }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language as Locale;
  const theme = useTheme();
  const { receipt } = outcome;
  if (!receipt) return null;
  const mdl = (minor: number) => formatMdl(minor, locale);
  const points = lookup.summary.points;
  return (
    <View testID="receipt" style={{ gap: theme.spacing.sm, padding: theme.spacing.xl, borderRadius: theme.radius.xl, backgroundColor: theme.colors.surface }}>
      <Line label={t('scan.done.bill')} value={mdl(receipt.billMinor)} />
      {receipt.discountMinor > 0 ? (
        <Line label={t('scan.done.discount', { percent: receipt.discountPercent })} value={`−${mdl(receipt.discountMinor)}`} tone="primaryInk" />
      ) : null}
      {receipt.pointsUsed > 0 ? <Line label={t('scan.done.pointsUsed')} value={`−${mdl(receipt.pointsUsed * LIMITS.minorPerPoint)}`} tone="primaryInk" /> : null}
      {receipt.pointsEarned > 0 ? <Line label={t('scan.done.pointsEarned')} value={`+${receipt.pointsEarned}`} /> : null}
      {points ? <Line label={t('scan.done.pointsTotal')} value={t('shopCard.points', { count: points.balance })} /> : null}
    </View>
  );
}

/** After an action: what was recorded (a solid green card), the receipt, and the next step in thumb reach. */
function ResultStep({ state, redeem, undo, retry, next, keypad, canUndo, willReturn }: Props & { state: Shown }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language as Locale;
  const theme = useTheme();
  const { colors } = theme;
  const result = state.step === 'done' ? state : state.step === 'submitting' ? state.from : null;
  if (!result) return null;
  const busy = state.step === 'submitting' ? state.action : null;
  const error = state.step === 'submitting' ? undefined : state.error;
  const again = state.step === 'submitting' ? (state.isRetry ? state : undefined) : state.retry;
  const progress = state.lookup.progress;
  const readyRewards = progress?.readyRewards ?? 0;
  const { outcome } = result;
  const visit = outcome.kind === 'visit' ? outcome : null;
  const recorded = !error && outcome.kind !== 'undo';
  const rewardEarned = visit?.rewardEarned === true && readyRewards > 0;
  const name = state.lookup.customer.firstName?.trim() || t('scan.customer.noName');
  const stampedText = visit && visit.stamps > 0 ? (visit.stamps === 1 ? t('scan.done.stampedOne') : t('scan.done.stampedMany', { amount: visit.stamps })) : null;
  const headline = error
    ? null
    : outcome.kind === 'undo'
      ? t('scan.done.undone')
      : outcome.kind === 'redeem'
        ? t('scan.done.redeemed')
        : visit?.receipt
          ? t('scan.done.visit')
          : stampedText;
  const ink = recorded ? 'onPrimary' : 'text';
  const readyText = readyRewards > 1 ? t('cards.rewardsReady', { count: readyRewards }) : readyRewards === 1 ? t('cards.rewardReady') : null;
  const left = useCooldowns(state.lookup);
  // After a stamp-only visit the bill of the same purchase is typed from here, no rescan (I1).
  const billNext = state.step === 'done' && recorded && visit !== null && visit.receipt === null && takesBill(state.lookup) && left.bill === 0;

  return (
    <Split>
      <View style={{ gap: theme.spacing.lg }}>
        <View
          testID="customer-card"
          accessible
          accessibilityLiveRegion="assertive"
          accessibilityLabel={[headline, progress ? t('scan.customer.progressLabel', { name, stamps: progress.stamps, target: progress.target }) : name, readyText]
            .filter(Boolean)
            .join('. ')}
          style={{ gap: theme.spacing.md, padding: theme.spacing.xl, borderRadius: theme.radius.xl, backgroundColor: recorded ? colors.primary : colors.surface }}
        >
          {headline ? (
            <View style={[styles.row, { gap: theme.spacing.md }]}>
              {recorded ? (
                <View style={[styles.mark, { backgroundColor: colors.onPrimary }]}>
                  <Icon name="check" color={colors.primary} size={22} />
                </View>
              ) : null}
              <Text variant="heading" color={ink} style={styles.grow}>
                {headline}
              </Text>
            </View>
          ) : null}
          <Text variant="bodyStrong" color={ink}>
            {visit?.receipt && stampedText ? `${name} · ${stampedText}` : name}
          </Text>
          {visit?.receipt && !error ? (
            // What the cashier takes from the customer: the one figure that must be in view on any phone.
            <View accessible accessibilityLabel={`${t('scan.done.pay')}: ${formatMdl(visit.receipt.payMinor, locale)}`} style={[styles.line, { columnGap: theme.spacing.md }]}>
              <Text variant="bodyStrong" color={ink} style={styles.lineLabel}>
                {t('scan.done.pay')}
              </Text>
              <Text variant="title" color={ink} style={styles.digits} maxFontSizeMultiplier={FIGURE_MAX_FONT_SCALE}>
                {formatMdl(visit.receipt.payMinor, locale)}
              </Text>
            </View>
          ) : null}
          {progress ? (
            <>
              {rewardEarned ? (
                <Text variant="title" color={ink}>
                  {t('scan.done.rewardEarned')}
                </Text>
              ) : null}
              <Text variant={rewardEarned ? 'label' : 'title'} color={recorded ? ink : 'primaryInk'} style={styles.digits} maxFontSizeMultiplier={FIGURE_MAX_FONT_SCALE}>
                {`${progress.stamps}/${progress.target}`}
              </Text>
              <StampHoles total={progress.target} filled={progress.stamps} size="large" ready={readyRewards > 0} onInk={recorded} />
              {readyText && !(rewardEarned && readyRewards === 1) ? (
                <View style={[styles.ready, { borderRadius: theme.radius.pill, paddingHorizontal: theme.spacing.md, backgroundColor: colors.accent }]}>
                  <Text variant="label" color="onAccent">
                    {readyText}
                  </Text>
                </View>
              ) : null}
            </>
          ) : null}
        </View>
        {visit && !error ? <ReceiptCard outcome={visit} lookup={state.lookup} /> : null}
      </View>

      <View style={{ gap: theme.spacing.md }}>
        {again ? <Button size="hero" label={t('common.retry')} loading={busy !== null} onPress={retry} /> : null}
        {billNext && !again ? (
          <Button testID="bill-button" label={t('scan.customer.bill')} disabled={busy !== null} onPress={() => keypad(true, left.stamps > 0)} />
        ) : null}
        {again || readyRewards === 0 ? null : (
          <Button
            variant={rewardEarned ? 'primary' : 'secondary'}
            label={t('scan.customer.redeem')}
            loading={busy === 'redeem'}
            disabled={busy !== null && busy !== 'redeem'}
            onPress={redeem}
          />
        )}
        <Button variant={rewardEarned || again ? 'secondary' : 'inverse'} label={t('scan.done.next')} disabled={busy !== null} onPress={next} />
        {result.last && canUndo && !again ? (
          <Button
            variant="quiet"
            label={t(result.last.kind === 'visit' ? 'scan.done.undoVisit' : 'scan.done.undoRedeem')}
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
      </View>
    </Split>
  );
}

/**
 * The customer at the till, from the lookup to the result. A stamp is one tap; a bill is the amount
 * and one tap. A recorded action turns the card solid green; a failure is a red-edged notice that
 * starts with whether anything was recorded. No authored motion: this screen is used all day.
 */
export function CustomerPanel(props: Props) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const { state, maxBillMinor, touch } = props;
  const left = useCooldowns(state.lookup);
  const result = state.step === 'done' || (state.step === 'submitting' && state.from !== null);
  const error = state.step === 'submitting' ? undefined : state.error;
  const problem = error ? problemCopy(t, i18n.language as Locale, state, error, maxBillMinor, left) : null;
  const editing = state.step === 'done' ? null : state;
  const slow =
    state.step === 'submitting' && state.slow ? (
      <Text variant="caption" color="textMuted" accessibilityLiveRegion="polite">
        {t('scan.customer.slow')}
      </Text>
    ) : null;

  return (
    <View style={styles.fill} onTouchStart={result ? touch : undefined}>
      <Chrome.Provider value={{ head: problem ? <Notice title={problem.title} body={problem.body} /> : null, foot: slow }}>
        {result || !editing ? (
          <ResultStep {...props} />
        ) : editing.keypad ? (
          <AmountStep {...props} state={editing} />
        ) : (
          <CustomerStep {...props} state={editing} />
        )}
      </Chrome.Provider>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between' },
  lineLabel: { flexShrink: 1 },
  avatar: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  mark: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  back: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, alignItems: 'center', justifyContent: 'center' },
  name: { maxWidth: '40%', textAlign: 'right' },
  grow: { flex: 1 },
  center: { textAlign: 'center' },
  digits: { fontVariant: ['tabular-nums'] },
  ready: { alignSelf: 'flex-start', paddingVertical: 6 },
  stepper: { borderWidth: 1.5 },
  stepKey: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
  stepValue: { minWidth: 32, textAlign: 'center' },
  toggle: { flexDirection: 'row', alignItems: 'center', minHeight: touchTarget + 12 },
  box: { width: 24, height: 24, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
