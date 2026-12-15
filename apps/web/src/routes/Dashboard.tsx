import { rewardText, type BusinessStatus } from '@bonusgo/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { LoadError } from '../components/Loading';
import { Notice } from '../components/Notice';
import { currentLocale } from '../i18n';
import { useMe } from '../session';
import { useBusiness } from './BusinessLayout';
import { usePrograms } from './Programs';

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
  const programs = usePrograms(business.businessId);
  const data = programs.data;
  const stamps = data?.stamps?.enabled ? data.stamps : null;
  const discount = data?.discount?.enabled ? data.discount : null;
  const points = data?.points?.enabled ? data.points : null;
  const anyOn = Boolean(stamps || discount || points);
  const base = `/b/${business.businessId}`;
  const approved = business.businessStatus === 'approved';
  const lang = currentLocale();

  return (
    <div className="stack-xl">
      <h1>{business.businessName}</h1>
      <StatusBanner status={business.businessStatus} />

      {approved && anyOn ? (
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
        {programs.isPending ? (
          <p className="muted">{t('common.loading')}</p>
        ) : programs.isError ? (
          <LoadError error={programs.error} onRetry={() => void programs.refetch()} />
        ) : anyOn ? (
          <ul className="program-lines">
            {stamps ? (
              <li className="ticket-line" lang={lang}>
                {t('dashboard.stampsLine', { count: stamps.stampsRequired, stamp: stamps.stampName, reward: rewardText(stamps, lang) })}
              </li>
            ) : null}
            {discount ? <li className="ticket-line">{t('dashboard.discountLine', { percent: discount.levels[discount.levels.length - 1]!.percent })}</li> : null}
            {points ? <li className="ticket-line">{t('dashboard.pointsLine', { percent: points.percent })}</li> : null}
          </ul>
        ) : (
          <p>{t('dashboard.programMissing')}</p>
        )}
        <div>
          <Link to={`${base}/program`} className={programs.isSuccess && !anyOn ? 'btn btn-primary' : 'btn btn-secondary'}>
            {anyOn ? t('dashboard.programEdit') : t('dashboard.programSet')}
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
  const { data: me } = useMe();
  const staffAt = me?.memberships.filter((m) => m.role === 'staff') ?? [];
  return (
    <div className="stack-xl">
      <h1>{t('home.staffTitle')}</h1>
      <Notice>
        <p>{t('home.staffBody')}</p>
      </Notice>
      {staffAt.length > 0 ? (
        <ul className="program-lines">
          {staffAt.map((m) => (
            <li key={m.businessId}>
              <Link to={`/b/${m.businessId}/program`} className="btn btn-secondary">
                {t('home.staffPrograms', { business: m.businessName })}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <div>
        <Link to="/signup" className="btn btn-quiet">
          {t('home.staffSignup')}
        </Link>
      </div>
    </div>
  );
}
