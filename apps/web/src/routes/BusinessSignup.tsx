import { CATEGORIES, CITIES, signUpBusinessBody, type Business, type SignUpBusinessBody } from '@bonusgo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { api, toApiError } from '../api';
import { Button } from '../components/Button';
import { SelectField, TextField } from '../components/Field';
import { Notice } from '../components/Notice';
import { fieldErrors, useFocusInvalid, useSingleFlight } from '../forms';
import { errorMessage } from '../i18n';
import { ME_KEY, ownerMemberships, useMe } from '../session';

type Form = Record<keyof SignUpBusinessBody, string>;
type Errors = Partial<Record<keyof SignUpBusinessBody, string>>;

const empty: Form = { name: '', category: '', city: CITIES.length === 1 ? CITIES[0] : '', ownerName: '', email: '', address: '' };

export function BusinessSignup() {
  const { t } = useTranslation();
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [form, setForm] = useState<Form>(empty);
  const [errors, setErrors] = useState<Errors>({});
  const { ref, focusInvalid } = useFocusInvalid();
  const once = useSingleFlight();

  const signUp = useMutation({
    mutationFn: (body: SignUpBusinessBody) => api<Business>('/businesses', { method: 'POST', body }),
    onSuccess: async (business) => {
      await queryClient.invalidateQueries({ queryKey: ME_KEY });
      void navigate(`/b/${business.id}`);
    },
  });

  const set = (key: keyof Form) => (event: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [key]: event.target.value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = signUpBusinessBody.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error, t('signup.errors', { returnObjects: true }) as Record<keyof Form, string>));
      focusInvalid();
      return;
    }
    setErrors({});
    void once(() => signUp.mutateAsync(parsed.data));
  }

  const hasBusiness = me ? ownerMemberships(me).length > 0 : false;

  return (
    <form ref={ref} className="form" onSubmit={submit} noValidate>
      {hasBusiness ? (
        <div>
          <Link to="/" className="btn btn-quiet">
            {t('signup.back')}
          </Link>
        </div>
      ) : null}
      <div className="page-head">
        <h1>{t('signup.title')}</h1>
        <p>{t('signup.subtitle')}</p>
      </div>

      <TextField label={t('signup.name')} placeholder={t('signup.namePlaceholder')} autoComplete="organization" maxLength={80} value={form.name} onChange={set('name')} error={errors.name} />
      <div className="form-row">
        <SelectField label={t('signup.category')} value={form.category} onChange={set('category')} error={errors.category}>
          <option value="" disabled>
            {t('signup.categoryChoose')}
          </option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(`categories.${c}`)}
            </option>
          ))}
        </SelectField>
        <SelectField label={t('signup.city')} value={form.city} onChange={set('city')} error={errors.city}>
          {CITIES.map((c) => (
            <option key={c} value={c}>
              {t(`cities.${c}`)}
            </option>
          ))}
        </SelectField>
      </div>
      <TextField label={t('signup.address')} placeholder={t('signup.addressPlaceholder')} autoComplete="street-address" maxLength={200} value={form.address} onChange={set('address')} error={errors.address} />
      <TextField label={t('signup.ownerName')} hint={t('signup.ownerNameHint')} autoComplete="name" maxLength={80} value={form.ownerName} onChange={set('ownerName')} error={errors.ownerName} />
      <TextField label={t('signup.email')} hint={t('signup.emailHint')} type="email" inputMode="email" autoComplete="email" maxLength={254} value={form.email} onChange={set('email')} error={errors.email} />

      {signUp.isError ? <Notice tone="danger" role="alert" title={errorMessage(toApiError(signUp.error).code)} /> : null}

      <Button type="submit" busy={signUp.isPending} block>
        {signUp.isPending ? t('common.sending') : t('signup.submit')}
      </Button>
    </form>
  );
}
