import { updateProfileBody, type MeResponse } from '@bonusgo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { api, toApiError } from '../api';
import { Button } from '../components/Button';
import { TextField } from '../components/Field';
import { errorMessage } from '../i18n';
import { useSingleFlight } from '../forms';
import { ME_KEY } from '../session';

/** Asked once, right after the first login, with the same PATCH /me as the app. */
export function AskName() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [firstName, setFirstName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const once = useSingleFlight();
  const save = useMutation({
    mutationFn: (name: string) => api<MeResponse>('/me', { method: 'PATCH', body: { firstName: name } }),
    onSuccess: (me) => queryClient.setQueryData(ME_KEY, me),
    onError: (e) => {
      setError(errorMessage(toApiError(e).code));
      inputRef.current?.focus();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = updateProfileBody.shape.firstName.safeParse(firstName);
    if (!parsed.success || !parsed.data) {
      setError(t('name.required'));
      inputRef.current?.focus();
      return;
    }
    setError(null);
    const name = parsed.data;
    void once(() => save.mutateAsync(name));
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      <div className="page-head">
        <h1>{t('name.title')}</h1>
        <p>{t('name.subtitle')}</p>
      </div>
      <TextField
        ref={inputRef}
        label={t('name.label')}
        autoComplete="given-name"
        maxLength={40}
        value={firstName}
        onChange={(e) => setFirstName(e.target.value)}
        error={error}
        autoFocus
      />
      <Button type="submit" busy={save.isPending} block>
        {save.isPending ? t('common.saving') : t('name.save')}
      </Button>
    </form>
  );
}
