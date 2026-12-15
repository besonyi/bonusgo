import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, useNavigate } from 'react-router';
import { api } from '../api';
import { currentLocale, setLanguage, type Locale } from '../i18n';
import { useCachedMe } from '../session';

function LanguageSwitch() {
  const { t } = useTranslation();
  const active = currentLocale();
  const options: { locale: Locale; short: string; name: string }[] = [
    { locale: 'ro', short: t('language.roShort'), name: t('language.roName') },
    { locale: 'ru', short: t('language.ruShort'), name: t('language.ruName') },
    { locale: 'en', short: t('language.enShort'), name: t('language.enName') },
  ];
  return (
    <div className="segmented" role="group" aria-label={t('language.label')}>
      {options.map((o) => (
        <button
          key={o.locale}
          type="button"
          lang={o.locale}
          aria-label={`${o.short} · ${o.name}`} // starts with the visible text (label in name)
          aria-pressed={active === o.locale}
          onClick={() => void setLanguage(o.locale)}
        >
          {o.short}
        </button>
      ))}
    </div>
  );
}

/** Header on every route: wordmark, admin link, language switch and logout. */
export function Shell() {
  const { t } = useTranslation();
  const me = useCachedMe();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const logout = useMutation({
    mutationFn: () => api('/auth/logout', { method: 'POST' }),
    // Signed out either way: an expired session is as good as a revoked one here.
    onSettled: () => {
      queryClient.clear();
      void navigate('/login', { replace: true });
    },
  });

  return (
    <>
      <a className="skip-link" href="#main">
        {t('header.skip')}
      </a>
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="wordmark" aria-label={t('header.home')}>
            <span className="wordmark-name">
              Bonus<span className="wordmark-go">Go</span>
            </span>
            <span className="wordmark-sub">{t('header.forBusiness')}</span>
          </Link>
          <div className="topbar-actions">
            {me?.isPlatformAdmin ? (
              <Link to="/admin" className="btn btn-quiet">
                {t('header.admin')}
              </Link>
            ) : null}
            <LanguageSwitch />
            {me ? (
              <button type="button" className="btn btn-quiet" onClick={() => !logout.isPending && logout.mutate()}>
                {t('header.logout')}
              </button>
            ) : null}
          </div>
        </div>
      </header>
      <main id="main" className="page" tabIndex={-1}>
        <Outlet />
      </main>
    </>
  );
}
