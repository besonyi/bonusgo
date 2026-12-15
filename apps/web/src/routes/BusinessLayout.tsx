import { useTranslation } from 'react-i18next';
import { Navigate, NavLink, Outlet, useLocation, useNavigate, useOutletContext, useParams } from 'react-router';
import { SelectField } from '../components/Field';
import { ownerMemberships, useMe, type Membership } from '../session';

export function useBusiness(): Membership {
  return useOutletContext<Membership>();
}

/** `/b/:businessId/…`: the owner's business pages, with a switcher when they own several; staff see the programmes only. */
export function BusinessLayout() {
  const { t } = useTranslation();
  const { businessId } = useParams();
  const { data: me } = useMe();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  if (!me) return null;

  const owned = ownerMemberships(me);
  // Owners get every page; staff may only read the programmes (they set nothing on the website).
  const business = me.memberships.find((m) => m.businessId === businessId);
  if (!business) return <Navigate to="/" replace />;
  const isOwner = business.role === 'owner';

  const base = `/b/${business.businessId}`;
  const section = pathname.slice(base.length); // '', '/program' or '/staff'
  if (!isOwner && section !== '/program') return <Navigate to={`${base}/program`} replace />;

  return (
    <div className="stack-xl">
      <div className="business-head">
        {isOwner && owned.length > 1 ? (
          <div className="switcher">
            <SelectField label={t('business.switchLabel')} value={business.businessId} onChange={(e) => void navigate(`/b/${e.target.value}${section}`)}>
              {owned.map((m) => (
                <option key={m.businessId} value={m.businessId}>
                  {m.businessName}
                </option>
              ))}
            </SelectField>
          </div>
        ) : section ? (
          <p className="business-name">{business.businessName}</p>
        ) : null}
        <nav aria-label={t('business.navLabel')}>
          <ul className="tabs">
            {isOwner ? (
              <li>
                <NavLink to={base} end className="tab">
                  {t('business.navOverview')}
                </NavLink>
              </li>
            ) : null}
            <li>
              <NavLink to={`${base}/program`} className="tab">
                {t('business.navProgram')}
              </NavLink>
            </li>
            {isOwner ? (
              <li>
                <NavLink to={`${base}/staff`} className="tab">
                  {t('business.navStaff')}
                </NavLink>
              </li>
            ) : null}
          </ul>
        </nav>
      </div>
      <Outlet context={business} />
    </div>
  );
}
