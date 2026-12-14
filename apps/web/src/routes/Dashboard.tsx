import type { BusinessStatus } from '@bonusgo/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { LoadError } from '../components/Loading';
import { Notice } from '../components/Notice';
import { currentLocale } from '../i18n';
import { useMe } from '../session';
import { useBusiness } from './BusinessLayout';
import { useProgram } from './Program';

const TONE: Record<BusinessStatus, 'neutral' | 'success' | 'danger'> = {
  pending: 'neutral',
  approved: 'success',
  rejected: 'danger',
  suspended: 'danger',
};

function StatusBanner({ status }: { status: BusinessStatus }) {
  const { t } = useTranslation();
  return (
    <Notice tone={TONE[status]} title={t(`status.${status}Title`)}>
      <p>{t(`status.${status}Body`)}</p>
    </Notice>
  );
}

export function Dashboard() {
  const { t } = useTranslation();
  const business = useBusiness();
  const { data: me } = useMe();
  const program = useProgram(business.businessId);
  const base = `/b/${business.businessId}`;
  const approved = business.businessStatus === 'approved';
  const lang = currentLocale();

  return (
    <div className="stack-xl">
      <h1>{business.businessName}</h1>
      <StatusBanner status={business.businessStatus} />

      {approved && program.data ? (
        <section className="section" aria-labelledby="start-title">
          <h2 id="start-title">{t('dashboard.startTitle')}</h2>
          <ol className="steps">
            <li>{t('dashboard.startInstall')}</li>
            <li>{t('dashboard.startLogin', { phone: me?.user.phone ?? '' })}</li>
            <li>{t('dashboard.startScan')}</li>
          </ol>
        </section>
      ) : null}

      <section className="section" aria-labelledby="program-title">
        <h2 id="program-title">{t('dashboard.programTitle')}</h2>
        {program.isPending ? (
          <p className="muted">{t('common.loading')}</p>
        ) : program.isError ? (
          <LoadError error={program.error} onRetry={() => void program.refetch()} />
        ) : program.data ? (
          <p className="ticket-line" lang={lang}>
            {t('program.previewLine', {
              count: program.data.stampsRequired,
              stamp: program.data.stampName,
              reward: lang === 'ru' ? program.data.rewardTextRu : program.data.rewardTextRo,
            })}
          </p>
        ) : (
          <p>{t('dashboard.programMissing')}</p>
        )}
        <div>
          <Link to={`${base}/program`} className={program.data === null ? 'btn btn-primary' : 'btn btn-secondary'}>
            {program.data ? t('dashboard.programEdit') : t('dashboard.programSet')}
          </Link>
        </div>
      </section>

      <section className="section" aria-labelledby="staff-title">
        <h2 id="staff-title">{t('dashboard.staffTitle')}</h2>
        <p>{t('dashboard.staffBody')}</p>
        <div>
          <Link to={`${base}/staff`} className="btn btn-secondary">
            {t('dashboard.staffLink')}
          </Link>
        </div>
      </section>

      <div>
        <Link to="/signup" className="btn btn-quiet">
          {t('business.addAnother')}
        </Link>
      </div>
    </div>
  );
}

/** A user who only works at a business: everything they need is in the app. */
export function StaffOnly() {
  const { t } = useTranslation();
  return (
    <div className="stack-xl">
      <h1>{t('home.staffTitle')}</h1>
      <Notice>
        <p>{t('home.staffBody')}</p>
      </Notice>
      <div>
        <Link to="/signup" className="btn btn-quiet">
          {t('home.staffSignup')}
        </Link>
      </div>
    </div>
  );
}
