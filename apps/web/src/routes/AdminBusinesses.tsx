import type { AdminBusiness } from '@bonusgo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { api, toApiError } from '../api';
import { Button } from '../components/Button';
import { Confirm } from '../components/Confirm';
import { LoadError, Loading } from '../components/Loading';
import { Notice } from '../components/Notice';
import { currentLocale, errorMessage } from '../i18n';

const FILTERS = ['pending', 'approved', 'rejected'] as const;
type Filter = (typeof FILTERS)[number];
type Action = 'approve' | 'reject';

const EMPTY = { pending: 'admin.emptyPending', approved: 'admin.emptyApproved', rejected: 'admin.emptyRejected' } as const;

const listKey = (status: Filter) => ['admin', 'businesses', status] as const;

function isFilter(value: string | null): value is Filter {
  return (FILTERS as readonly string[]).includes(value ?? '');
}

const DATE_LOCALE = { ro: 'ro-MD', ru: 'ru-MD', en: 'en-GB' } as const;

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(DATE_LOCALE[currentLocale()], { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
}

function BusinessRow({ business, onDecide }: { business: AdminBusiness; onDecide: (action: Action) => void }) {
  const { t } = useTranslation();
  const titleId = useId();
  const [confirming, setConfirming] = useState(false);
  const rejectRef = useRef<HTMLButtonElement>(null);
  const canApprove = business.status === 'pending' || business.status === 'rejected';
  const canReject = business.status === 'pending';
  const known = (group: 'categories' | 'cities', value: string) => t(`${group}.${value}`, { defaultValue: value });

  return (
    <li>
      <article className="row" aria-labelledby={titleId}>
        <h2 id={titleId} className="row-title">
          {business.name}
        </h2>
        <dl className="facts">
          <dt>{t('admin.category')}</dt>
          <dd>{known('categories', business.category)}</dd>
          <dt>{t('admin.city')}</dt>
          <dd>{known('cities', business.city)}</dd>
          <dt>{t('admin.owner')}</dt>
          <dd>{business.ownerName}</dd>
          <dt>{t('admin.phone')}</dt>
          <dd className="num">{business.ownerPhone ? <a href={`tel:${business.ownerPhone}`}>{business.ownerPhone}</a> : t('admin.noPhone')}</dd>
          <dt>{t('admin.email')}</dt>
          <dd>
            <a href={`mailto:${business.email}`}>{business.email}</a>
          </dd>
          <dt>{t('admin.signedUp')}</dt>
          <dd className="num">
            <time dateTime={business.createdAt}>{formatDate(business.createdAt)}</time>
          </dd>
        </dl>
        {confirming ? (
          <Confirm
            question={t('admin.rejectConfirm', { name: business.name })}
            confirmLabel={t('admin.rejectYes')}
            onConfirm={() => onDecide('reject')}
            onCancel={() => {
              setConfirming(false);
              requestAnimationFrame(() => rejectRef.current?.focus());
            }}
          />
        ) : canApprove || canReject ? (
          <div className="actions">
            {canApprove ? <Button onClick={() => onDecide('approve')}>{t('admin.approve')}</Button> : null}
            {canReject ? (
              <Button ref={rejectRef} variant="danger" onClick={() => setConfirming(true)}>
                {t('admin.reject')}
              </Button>
            ) : null}
          </div>
        ) : null}
      </article>
    </li>
  );
}

export function AdminBusinesses() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const param = params.get('status');
  const status: Filter = isFilter(param) ? param : 'pending';
  const key = listKey(status);
  const list = useQuery({ queryKey: key, queryFn: () => api<AdminBusiness[]>(`/admin/businesses?status=${status}`) });
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const title = useRef<HTMLHeadingElement>(null);

  // The row leaves the list at once; if the server refuses, it goes back where it was.
  const decide = useMutation({
    mutationFn: ({ business, action }: { business: AdminBusiness; action: Action }) =>
      api(`/admin/businesses/${business.id}/${action}`, { method: 'POST' }),
    onMutate: async ({ business }) => {
      setFeedback(null);
      await queryClient.cancelQueries({ queryKey: key });
      const index = queryClient.getQueryData<AdminBusiness[]>(key)?.findIndex((b) => b.id === business.id) ?? -1;
      queryClient.setQueryData<AdminBusiness[]>(key, (rows) => rows?.filter((b) => b.id !== business.id));
      title.current?.focus(); // the pressed button is about to disappear
      return { index, key };
    },
    onError: (error, { business }, context) => {
      if (context && context.index >= 0) {
        queryClient.setQueryData<AdminBusiness[]>(context.key, (rows = []) =>
          rows.some((b) => b.id === business.id) ? rows : [...rows.slice(0, context.index), business, ...rows.slice(context.index)],
        );
      }
      setFeedback({ tone: 'danger', text: t('admin.failed', { name: business.name, message: errorMessage(toApiError(error).code) }) });
    },
    onSuccess: (_result, { business, action }) => {
      setFeedback({ tone: 'success', text: t(action === 'approve' ? 'admin.didApprove' : 'admin.didReject', { name: business.name }) });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['admin', 'businesses'] }),
  });

  return (
    <div className="stack-xl">
      <h1 ref={title} tabIndex={-1}>
        {t('admin.title')}
      </h1>
      <nav aria-label={t('admin.filterLabel')}>
        <ul className="tabs">
          {FILTERS.map((f) => (
            <li key={f}>
              <Link to={`/admin?status=${f}`} className="tab" aria-current={f === status ? 'page' : undefined}>
                {t(`admin.${f}`)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="live-slot" aria-live="polite">
        {feedback?.tone === 'success' ? <Notice tone="success" title={feedback.text} /> : null}
      </div>
      {feedback?.tone === 'danger' ? <Notice tone="danger" role="alert" title={feedback.text} /> : null}

      <section className="stack" aria-labelledby="admin-list-title">
        <h2 id="admin-list-title" className="visually-hidden">
          {t(`admin.${status}`)}
        </h2>
        {list.isPending ? (
          <Loading />
        ) : list.isError ? (
          <LoadError error={list.error} onRetry={() => void list.refetch()} />
        ) : list.data.length === 0 ? (
          <p className="muted">{t(EMPTY[status])}</p>
        ) : (
          <ul className="rows">
            {list.data.map((b) => (
              <BusinessRow key={b.id} business={b} onDecide={(action) => decide.mutate({ business: b, action })} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
