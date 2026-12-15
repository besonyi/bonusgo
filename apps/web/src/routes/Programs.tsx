import { CATEGORIES, CATEGORY_INK, formatMdl, type Business, type Category, type Programs as ProgramsBody } from '@bonusgo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { api, toApiError } from '../api';
import { Button } from '../components/Button';
import { LoadError, Loading } from '../components/Loading';
import { Notice } from '../components/Notice';
import { DiscountBlock, InkBlock, LimitsBlock, PointsBlock, StampsBlock, type BlockProps } from '../components/programs/Blocks';
import { comparable, toBody, toForm, validate, type FormErrors, type Messages, type ProgramsForm } from '../components/programs/model';
import { ShopCardPreview } from '../components/ShopCardPreview';
import { useFocusInvalid, useSingleFlight } from '../forms';
import { currentLocale, errorMessage } from '../i18n';
import { useBusiness } from './BusinessLayout';

const programsKey = (businessId: string) => ['programs', businessId] as const;

/** The business's three programmes (each null until first saved), its bill ceiling and ink. */
export function usePrograms(businessId: string) {
  return useQuery({ queryKey: programsKey(businessId), queryFn: () => api<ProgramsBody>(`/businesses/${businessId}/programs`) });
}

/** The category decides the default ink. If it can't be read the page still works, with the "other" ink. */
function useCategory(businessId: string): { pending: boolean; category: Category | null } {
  const business = useQuery({ queryKey: ['business', businessId], queryFn: () => api<Business>(`/businesses/${businessId}`) });
  const category = business.data?.category;
  return {
    pending: business.isPending,
    category: category && (CATEGORIES as readonly string[]).includes(category) ? (category as Category) : null,
  };
}

function useMessages(): Messages {
  const { t } = useTranslation();
  const locale = currentLocale();
  return {
    stamps: t('programs.stamps.errors', { returnObjects: true }) as Messages['stamps'],
    welcomeBonusTooHigh: (required) => t('programs.stamps.welcomeBonusTooHigh', { required, max: required - 2 }),
    spend: t('programs.discount.errors.spend'),
    percent: t('programs.discount.errors.percent'),
    spendOrder: (previous) => t('programs.discount.errors.spendOrder', { previous: formatMdl(previous, locale) }),
    percentOrder: (previous) => t('programs.discount.errors.percentOrder', { previous }),
    pointsPercent: t('programs.points.errors.percent'),
    // The message names the range; LimitsBlock words it.
    maxBill: 'maxBill',
  };
}

interface EditorProps {
  businessId: string;
  businessName: string;
  category: Category | null;
  saved: ProgramsBody;
  readOnly: boolean;
}

function ProgramsEditor({ businessId, businessName, category, saved, readOnly }: EditorProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const messages = useMessages();
  const initial = useMemo(() => toForm(saved), [saved]);
  const [form, setForm] = useState<ProgramsForm>(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const [justSaved, setJustSaved] = useState(false);
  const { ref, focusInvalid } = useFocusInvalid();
  const once = useSingleFlight();
  const dirty = comparable(form) !== comparable(initial);

  const save = useMutation({
    mutationFn: (body: ProgramsBody) => api<ProgramsBody>(`/businesses/${businessId}/programs`, { method: 'PUT', body }),
    onSuccess: (next) => {
      queryClient.setQueryData(programsKey(businessId), next);
      setForm(toForm(next));
      setJustSaved(true);
    },
  });

  const update: BlockProps['update'] = (change, ...cleared) => {
    setForm(change);
    setJustSaved(false);
    if (cleared.some((id) => errors[id])) {
      setErrors((e) => Object.fromEntries(Object.entries(e).filter(([id]) => !cleared.includes(id))));
    }
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    if (readOnly) return;
    const result = validate(toBody(form, saved), messages);
    if ('errors' in result) {
      setErrors(result.errors);
      setJustSaved(false);
      focusInvalid();
      return;
    }
    setErrors({});
    save.reset();
    void once(() => save.mutateAsync(result.data));
  }

  function discard() {
    setForm(initial);
    setErrors({});
    save.reset();
  }

  const blockProps: BlockProps = { form, errors, update, readOnly };
  const ink = form.inkColor ?? CATEGORY_INK[category ?? 'other'];

  return (
    <form ref={ref} className="programs" onSubmit={submit} noValidate>
      <fieldset className="programs-fields" disabled={readOnly}>
        <legend className="visually-hidden">{t('programs.title')}</legend>
        <StampsBlock {...blockProps} />
        <DiscountBlock {...blockProps} />
        <PointsBlock {...blockProps} />
        <LimitsBlock {...blockProps} />
        <InkBlock {...blockProps} category={category} />
      </fieldset>

      <aside className="programs-aside">
        <ShopCardPreview businessName={businessName} categoryLabel={category ? t(`categories.${category}`) : ''} ink={ink} form={form} />
      </aside>

      {readOnly ? null : (
        <div className="save-bar">
          {save.isError ? <Notice tone="danger" role="alert" title={errorMessage(toApiError(save.error).code)} /> : null}
          <div className="save-bar-row">
            <p className="status-line" role="status">
              {justSaved ? t('programs.saved') : dirty ? t('programs.dirty') : ''}
            </p>
            {dirty ? (
              <Button type="button" variant="secondary" onClick={discard} disabled={save.isPending}>
                {t('programs.discard')}
              </Button>
            ) : null}
            <Button type="submit" busy={save.isPending}>
              {save.isPending ? t('common.saving') : t('programs.save')}
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}

export function Programs() {
  const { t } = useTranslation();
  const business = useBusiness();
  const programs = usePrograms(business.businessId);
  // Waits for the category too, so the card isn't first drawn in the wrong colour.
  const { pending: categoryPending, category } = useCategory(business.businessId);
  const readOnly = business.role !== 'owner';
  return (
    <div className="stack-xl programs-page">
      <div className="page-head">
        <h1>{t('programs.title')}</h1>
        <p>{t('programs.intro')}</p>
      </div>
      {readOnly ? <Notice title={t('programs.readOnly')} /> : null}
      {programs.isPending || categoryPending ? (
        <Loading />
      ) : programs.isError ? (
        <LoadError error={programs.error} onRetry={() => void programs.refetch()} />
      ) : (
        <ProgramsEditor
          key={business.businessId}
          businessId={business.businessId}
          businessName={business.businessName}
          category={category}
          saved={programs.data}
          readOnly={readOnly}
        />
      )}
    </div>
  );
}
