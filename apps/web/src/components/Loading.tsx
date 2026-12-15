import { useTranslation } from 'react-i18next';
import { toApiError } from '../api';
import { errorMessage } from '../i18n';
import { Notice } from './Notice';

export function Loading() {
  const { t } = useTranslation();
  return (
    <div className="loading" role="status">
      <span className="spinner" aria-hidden="true" />
      <span className="visually-hidden">{t('common.loading')}</span>
    </div>
  );
}

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="stack">
      <Notice tone="danger" role="alert" title={errorMessage(toApiError(error).code)} />
      <div>
        <button type="button" className="btn btn-secondary" onClick={onRetry}>
          {t('common.retry')}
        </button>
      </div>
    </div>
  );
}
