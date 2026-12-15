import { LIMITS, programSchema, rewardText, type Program as ProgramValues } from '@bonusgo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { api, ApiError, toApiError } from '../api';
import { Button } from '../components/Button';
import { TextAreaField, TextField } from '../components/Field';
import { LoadError, Loading } from '../components/Loading';
import { Notice } from '../components/Notice';
import { StampHoles } from '../components/StampHoles';
import { fieldErrors, useFocusInvalid, useSingleFlight } from '../forms';
import { currentLocale, errorMessage } from '../i18n';
import { useBusiness } from './BusinessLayout';

const programKey = (businessId: string) => ['program', businessId] as const;

/** The business's stamp card, or null while none is set (the API answers 404 no_program). */
export function useProgram(businessId: string) {
  return useQuery({
    queryKey: programKey(businessId),
    queryFn: async () => {
      try {
        return await api<ProgramValues>(`/businesses/${businessId}/program`);
      } catch (e) {
        if (e instanceof ApiError && e.code === 'no_program') return null;
        throw e;
      }
    },
  });
}

type Form = Record<keyof ProgramValues, string>;
type Errors = Partial<Record<keyof ProgramValues, string>>;

function toForm(p: ProgramValues | null): Form {
  return p
    ? { stampName: p.stampName, stampsRequired: String(p.stampsRequired), welcomeBonus: String(p.welcomeBonus), rewardTextRo: p.rewardTextRo, rewardTextRu: p.rewardTextRu, rewardTextEn: p.rewardTextEn ?? '' }
    : { stampName: '', stampsRequired: '10', welcomeBonus: '0', rewardTextRo: '', rewardTextRu: '', rewardTextEn: '' };
}

/** An empty number field is missing, not zero. */
const toNumber = (value: string) => (value.trim() === '' ? Number.NaN : Number(value));

function inRange(value: number, min: number, max: number) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function Preview({ form }: { form: Form }) {
  const { t } = useTranslation();
  const lang = currentLocale();
  const count = toNumber(form.stampsRequired);
  const bonus = toNumber(form.welcomeBonus);
  const validCount = inRange(count, LIMITS.stampsRequiredMin, LIMITS.stampsRequiredMax);
  const validBonus = inRange(bonus, 0, LIMITS.welcomeBonusMax);
  const reward = rewardText(form, lang).trim();
  return (
    <section className="ticket" aria-labelledby="preview-title">
      <h2 id="preview-title" className="caption muted">
        {t('program.preview')}
      </h2>
      <p className="ticket-line">
        {t('program.previewLine', {
          count: validCount ? count : '…',
          stamp: form.stampName.trim() || t('program.previewStamp'),
          reward: reward || t('program.previewReward'),
        })}
      </p>
      {validCount ? (
        <>
          <StampHoles count={count} filled={validBonus ? bonus : 0} />
          <p className="caption muted">
            {t('program.previewHoles', { count })}
            {validBonus && bonus > 0 ? ` ${t('program.previewBonus', { bonus })}` : ''}
          </p>
        </>
      ) : null}
    </section>
  );
}

function ProgramForm({ businessId, initial }: { businessId: string; initial: ProgramValues | null }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Form>(() => toForm(initial));
  const [errors, setErrors] = useState<Errors>({});
  const [saved, setSaved] = useState(false);
  const { ref, focusInvalid } = useFocusInvalid();
  const once = useSingleFlight();

  const save = useMutation({
    mutationFn: (body: ProgramValues) => api<ProgramValues>(`/businesses/${businessId}/program`, { method: 'PUT', body }),
    onSuccess: (program) => {
      queryClient.setQueryData(programKey(businessId), program);
      setSaved(true);
    },
  });

  const set = (key: keyof Form) => (event: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [key]: event.target.value }));
    setSaved(false);
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = programSchema.safeParse({
      ...form,
      stampsRequired: toNumber(form.stampsRequired),
      welcomeBonus: toNumber(form.welcomeBonus),
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error, t('program.errors', { returnObjects: true }) as Record<keyof Form, string>));
      setSaved(false);
      focusInvalid();
      return;
    }
    setErrors({});
    void once(() => save.mutateAsync(parsed.data));
  }

  return (
    <form ref={ref} className="form" onSubmit={submit} noValidate>
      <TextField
        label={t('program.stampName')}
        hint={t('program.stampNameHint')}
        placeholder={t('program.stampNamePlaceholder')}
        maxLength={30}
        autoComplete="off"
        value={form.stampName}
        onChange={set('stampName')}
        error={errors.stampName}
      />
      <TextField
        label={t('program.stampsRequired')}
        hint={t('program.stampsRequiredHint')}
        className="input-number"
        type="number"
        inputMode="numeric"
        min={LIMITS.stampsRequiredMin}
        max={LIMITS.stampsRequiredMax}
        step={1}
        value={form.stampsRequired}
        onChange={set('stampsRequired')}
        error={errors.stampsRequired}
      />
      <TextField
        label={t('program.welcomeBonus')}
        hint={t('program.welcomeBonusHint')}
        className="input-number"
        type="number"
        inputMode="numeric"
        min={0}
        max={LIMITS.welcomeBonusMax}
        step={1}
        value={form.welcomeBonus}
        onChange={set('welcomeBonus')}
        error={errors.welcomeBonus}
      />
      <TextAreaField
        label={t('program.rewardTextRo')}
        hint={t('program.rewardHint')}
        placeholder={t('program.rewardTextRoPlaceholder')}
        lang="ro"
        maxLength={120}
        value={form.rewardTextRo}
        onChange={set('rewardTextRo')}
        error={errors.rewardTextRo}
      />
      <TextAreaField
        label={t('program.rewardTextRu')}
        hint={t('program.rewardHint')}
        placeholder={t('program.rewardTextRuPlaceholder')}
        lang="ru"
        maxLength={120}
        value={form.rewardTextRu}
        onChange={set('rewardTextRu')}
        error={errors.rewardTextRu}
      />
      <TextAreaField
        label={t('program.rewardTextEn')}
        hint={t('program.rewardTextEnHint')}
        placeholder={t('program.rewardTextEnPlaceholder')}
        lang="en"
        maxLength={80}
        value={form.rewardTextEn}
        onChange={set('rewardTextEn')}
        error={errors.rewardTextEn}
      />

      <Preview form={form} />

      {save.isError ? <Notice tone="danger" role="alert" title={errorMessage(toApiError(save.error).code)} /> : null}
      <div className="actions">
        <Button type="submit" busy={save.isPending}>
          {save.isPending ? t('common.saving') : t('program.save')}
        </Button>
        <p className="status-line" role="status">
          {saved ? t('program.saved') : ''}
        </p>
      </div>
    </form>
  );
}

export function Program() {
  const { t } = useTranslation();
  const { businessId } = useBusiness();
  const program = useProgram(businessId);
  return (
    <div className="stack-xl">
      <div className="page-head">
        <h1>{t('program.title')}</h1>
        <p>{t('program.intro')}</p>
      </div>
      {program.isPending ? (
        <Loading />
      ) : program.isError ? (
        <LoadError error={program.error} onRetry={() => void program.refetch()} />
      ) : (
        <ProgramForm key={businessId} businessId={businessId} initial={program.data} />
      )}
    </div>
  );
}
