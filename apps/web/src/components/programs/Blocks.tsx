import { CATEGORY_INK, formatMdl, INK_COLORS, LIMITS, type Category, type InkColor } from '@bonusgo/shared';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { currentLocale } from '../../i18n';
import { SelectField, TextAreaField, TextField } from '../Field';
import { canAddLevel, newLevel, VALIDITY_CHOICES, type FormErrors, type ProgramsForm } from './model';
import { icons, ProgramBlock } from './ProgramBlock';

export interface BlockProps {
  form: ProgramsForm;
  errors: FormErrors;
  /** Applies a change and clears the errors of the fields named. */
  update: (change: (form: ProgramsForm) => ProgramsForm, ...cleared: string[]) => void;
  readOnly: boolean;
}

const value = (e: { target: { value: string } }) => e.target.value;

export function StampsBlock({ form, errors, update }: BlockProps) {
  const { t } = useTranslation();
  const s = form.stamps;
  const id = useId();
  const set = (key: keyof typeof s) => (e: { target: { value: string } }) =>
    update((f) => ({ ...f, stamps: { ...f.stamps, [key]: value(e) } }), `stamps.${key}`);
  const required = Number(s.stampsRequired);
  const validRequired = Number.isInteger(required) && required >= LIMITS.stampsRequiredMin && required <= LIMITS.stampsRequiredMax;

  return (
    <ProgramBlock
      icon={icons.stamps}
      title={t('programs.stamps.title')}
      description={t('programs.stamps.description')}
      enabled={s.enabled}
      onToggle={(enabled) => update((f) => ({ ...f, stamps: { ...f.stamps, enabled } }))}
    >
      <div className="form-row">
        <TextField
          label={t('programs.stamps.stampsRequired')}
          className="input-number"
          type="number"
          inputMode="numeric"
          min={LIMITS.stampsRequiredMin}
          max={LIMITS.stampsRequiredMax}
          step={1}
          value={s.stampsRequired}
          onChange={set('stampsRequired')}
          error={errors['stamps.stampsRequired']}
        />
        <TextField
          label={t('programs.stamps.stampName')}
          hint={t('programs.stamps.stampNameHint')}
          placeholder={t('programs.stamps.stampNamePlaceholder')}
          maxLength={30}
          autoComplete="off"
          value={s.stampName}
          onChange={set('stampName')}
          error={errors['stamps.stampName']}
        />
      </div>
      <p className="program-callout">
        {t('programs.stamps.stampsRequiredHint')}
        {validRequired ? ` ${t('programs.stamps.paidLine', { paid: required - 1 })}` : ''}
      </p>
      <fieldset className="choice-group" aria-describedby={`${id}-per-hint`}>
        <legend className="choice-legend">{t('programs.stamps.stampPer')}</legend>
        <div className="choices">
          {(['visit', 'item'] as const).map((per) => (
            <label key={per} className="choice">
              <input
                type="radio"
                name={`${id}-per`}
                value={per}
                checked={s.stampPer === per}
                onChange={() => update((f) => ({ ...f, stamps: { ...f.stamps, stampPer: per } }))}
              />
              <span>{per === 'visit' ? t('programs.stamps.perVisit') : t('programs.stamps.perItem')}</span>
            </label>
          ))}
        </div>
        <p id={`${id}-per-hint`} className="field-hint">
          {s.stampPer === 'visit' ? t('programs.stamps.perVisitHint') : t('programs.stamps.perItemHint')}
        </p>
      </fieldset>
      <TextField
        label={t('programs.stamps.welcomeBonus')}
        hint={t('programs.stamps.welcomeBonusHint')}
        className="input-number"
        type="number"
        inputMode="numeric"
        min={0}
        max={LIMITS.welcomeBonusMax}
        step={1}
        value={s.welcomeBonus}
        onChange={set('welcomeBonus')}
        error={errors['stamps.welcomeBonus']}
      />
      <TextAreaField
        label={t('programs.stamps.rewardTextRo')}
        hint={t('programs.stamps.rewardHint')}
        placeholder={t('programs.stamps.rewardTextRoPlaceholder')}
        lang="ro"
        maxLength={120}
        value={s.rewardTextRo}
        onChange={set('rewardTextRo')}
        error={errors['stamps.rewardTextRo']}
      />
      <TextAreaField
        label={t('programs.stamps.rewardTextRu')}
        hint={t('programs.stamps.rewardHint')}
        placeholder={t('programs.stamps.rewardTextRuPlaceholder')}
        lang="ru"
        maxLength={120}
        value={s.rewardTextRu}
        onChange={set('rewardTextRu')}
        error={errors['stamps.rewardTextRu']}
      />
      <TextAreaField
        label={t('programs.stamps.rewardTextEn')}
        hint={t('programs.stamps.rewardTextEnHint')}
        placeholder={t('programs.stamps.rewardTextEnPlaceholder')}
        lang="en"
        maxLength={80}
        value={s.rewardTextEn}
        onChange={set('rewardTextEn')}
        error={errors['stamps.rewardTextEn']}
      />
    </ProgramBlock>
  );
}

export function DiscountBlock({ form, errors, update, readOnly }: BlockProps) {
  const { t } = useTranslation();
  const d = form.discount;
  const listRef = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  // After a row is added its spend field takes focus; after one is removed, the add button (or the first row).
  const pendingFocus = useRef<'add' | number | null>(null);
  useEffect(() => {
    const target = pendingFocus.current;
    pendingFocus.current = null;
    if (target === null) return;
    const spends = listRef.current?.querySelectorAll<HTMLElement>('[data-spend]');
    (target === 'add' ? (addRef.current ?? spends?.[0]) : spends?.[target])?.focus();
  }, [d.levels.length]);
  const validity = d.validityMonths === '' ? null : Number(d.validityMonths);
  // A value saved earlier that is not among today's choices stays selectable.
  const choices: number[] = validity !== null && !(VALIDITY_CHOICES as readonly number[]).includes(validity) ? [...VALIDITY_CHOICES, validity].sort((a, b) => a - b) : [...VALIDITY_CHOICES];

  const setLevel = (index: number, key: 'spend' | 'percent') => (e: { target: { value: string } }) =>
    update(
      (f) => ({ ...f, discount: { ...f.discount, levels: f.discount.levels.map((l, i) => (i === index ? { ...l, [key]: value(e) } : l)) } }),
      `discount.levels.${index}.${key}`,
    );

  function add() {
    const index = d.levels.length;
    update((f) => ({ ...f, discount: { ...f.discount, levels: [...f.discount.levels, newLevel()] } }));
    pendingFocus.current = index;
  }

  function remove(index: number) {
    // Errors are keyed by row number, so after a removal they no longer match: clear them all.
    const cleared = d.levels.flatMap((_, i) => [`discount.levels.${i}.spend`, `discount.levels.${i}.percent`]);
    update((f) => ({ ...f, discount: { ...f.discount, levels: f.discount.levels.filter((_, i) => i !== index) } }), ...cleared);
    pendingFocus.current = 'add';
  }

  return (
    <ProgramBlock
      icon={icons.discount}
      title={t('programs.discount.title')}
      description={t('programs.discount.description')}
      enabled={d.enabled}
      onToggle={(enabled) => update((f) => ({ ...f, discount: { ...f.discount, enabled } }))}
    >
      <div className="levels" ref={listRef}>
        {d.levels.map((level, i) => (
          <fieldset key={level.key} className="level">
            <legend className="visually-hidden">{t('programs.discount.level', { n: i + 1 })}</legend>
            <TextField
              label={t('programs.discount.spend')}
              unit="MDL"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              maxLength={14}
              data-spend=""
              value={level.spend}
              onChange={setLevel(i, 'spend')}
              error={errors[`discount.levels.${i}.spend`]}
            />
            <TextField
              label={t('programs.discount.percent')}
              unit="%"
              type="number"
              inputMode="numeric"
              min={LIMITS.discountPercentMin}
              max={LIMITS.discountPercentMax}
              step={1}
              value={level.percent}
              onChange={setLevel(i, 'percent')}
              error={errors[`discount.levels.${i}.percent`]}
            />
            {d.levels.length > 1 && !readOnly ? (
              <button type="button" className="icon-btn level-remove" aria-label={t('programs.discount.remove', { n: i + 1 })} onClick={() => remove(i)}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            ) : null}
          </fieldset>
        ))}
      </div>
      <p className="field-hint">{t('programs.discount.levelsHint')}</p>
      {readOnly ? null : canAddLevel(form) ? (
        <div>
          <button ref={addRef} type="button" className="btn btn-dashed" onClick={add}>
            <span aria-hidden="true">+</span> {t('programs.discount.add')}
          </button>
        </div>
      ) : (
        <p className="field-hint">{t('programs.discount.maxLevels', { max: LIMITS.discountLevelsMax })}</p>
      )}
      <SelectField
        label={t('programs.discount.validity')}
        hint={t('programs.discount.validityHint')}
        value={d.validityMonths}
        onChange={(e) => update((f) => ({ ...f, discount: { ...f.discount, validityMonths: value(e) } }))}
      >
        <option value="">{t('programs.discount.forever')}</option>
        {choices.map((months) => (
          <option key={months} value={String(months)}>
            {t('programs.discount.months', { count: months })}
          </option>
        ))}
      </SelectField>
    </ProgramBlock>
  );
}

export function PointsBlock({ form, errors, update }: BlockProps) {
  const { t } = useTranslation();
  return (
    <ProgramBlock
      icon={icons.points}
      title={t('programs.points.title')}
      description={t('programs.points.description')}
      enabled={form.points.enabled}
      onToggle={(enabled) => update((f) => ({ ...f, points: { ...f.points, enabled } }))}
    >
      <TextField
        label={t('programs.points.percent')}
        hint={t('programs.points.percentHint')}
        unit="%"
        className="input-number"
        type="number"
        inputMode="numeric"
        min={LIMITS.pointsPercentMin}
        max={LIMITS.pointsPercentMax}
        step={1}
        value={form.points.percent}
        onChange={(e) => update((f) => ({ ...f, points: { ...f.points, percent: value(e) } }), 'points.percent')}
        error={errors['points.percent']}
      />
    </ProgramBlock>
  );
}

function PlainBlock({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="section program" aria-labelledby={id}>
      <h2 id={id} className="program-title">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function LimitsBlock({ form, errors, update }: BlockProps) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const range = { min: formatMdl(LIMITS.maxBillMinorMin, locale), max: formatMdl(LIMITS.maxBillMinorMax, locale) };
  return (
    <PlainBlock title={t('programs.limits.title')}>
      <TextField
        label={t('programs.limits.maxBill')}
        hint={t('programs.limits.maxBillHint', range)}
        unit="MDL"
        className="input-money"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        maxLength={14}
        value={form.maxBill}
        onChange={(e) => update((f) => ({ ...f, maxBill: value(e) }), 'maxBill')}
        error={errors.maxBill ? t('programs.limits.errors.maxBill', range) : undefined}
      />
    </PlainBlock>
  );
}

const INK_NAMES: Record<InkColor, string> = {
  '#7A4A2B': 'coffee',
  '#2F4BA8': 'blue',
  '#B03A6E': 'raspberry',
  '#0E7490': 'teal',
  '#5B6B1F': 'olive',
  '#6D3FA0': 'violet',
  '#B4471F': 'brick',
  '#16181D': 'graphite',
};

/** The category's ink first (the default, null), then the eight inks, each a labelled radio. */
export function InkBlock({ form, update, category }: BlockProps & { category: Category | null }) {
  const { t } = useTranslation();
  const id = useId();
  const categoryInk = CATEGORY_INK[category ?? 'other'];
  const options: { value: InkColor | null; color: InkColor; label: string }[] = [
    { value: null, color: categoryInk, label: t('programs.ink.category') },
    ...INK_COLORS.map((color) => ({ value: color, color, label: t(`programs.ink.names.${INK_NAMES[color]}`) })),
  ];
  return (
    <PlainBlock title={t('programs.ink.title')}>
      <fieldset className="choice-group" aria-describedby={`${id}-hint`}>
        <legend className="visually-hidden">{t('programs.ink.title')}</legend>
        <p id={`${id}-hint`} className="field-hint">
          {t('programs.ink.hint')}
        </p>
        <div className="swatches">
          {options.map((o) => (
            <label key={o.value ?? 'category'} className={o.value === null ? 'swatch swatch-default' : 'swatch'}>
              <input
                type="radio"
                className="swatch-input"
                name={`${id}-ink`}
                checked={form.inkColor === o.value}
                onChange={() => update((f) => ({ ...f, inkColor: o.value }))}
              />
              <span className="swatch-dot" style={{ '--ink': o.color } as React.CSSProperties} aria-hidden="true" />
              <span className="swatch-label">{o.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </PlainBlock>
  );
}
