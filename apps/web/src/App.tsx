import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router';
import { setUnauthorizedHandler, toApiError } from './api';
import { LoadError, Loading } from './components/Loading';
import { Shell } from './components/Shell';
import { AdminBusinesses } from './routes/AdminBusinesses';
import { BusinessLayout } from './routes/BusinessLayout';
import { BusinessSignup } from './routes/BusinessSignup';
import { Dashboard, StaffOnly } from './routes/Dashboard';
import { Login } from './routes/Login';
import { AskName } from './routes/Name';
import { Programs } from './routes/Programs';
import { Staff } from './routes/Staff';
import { ownerMemberships, useMe } from './session';

/** A 401 from any call clears what we knew about the user and opens the login page. */
function UnauthorizedRedirect({ queryClient }: { queryClient: QueryClient }) {
  const navigate = useNavigate();
  useEffect(() => {
    setUnauthorizedHandler(() => {
      queryClient.removeQueries();
      void navigate('/login', { replace: true });
    });
    return () => setUnauthorizedHandler(null);
  }, [navigate, queryClient]);
  return null;
}

/** Signed-in routes: load the user; ask for a first name once before anything else. */
function RequireUser() {
  const me = useMe();
  if (me.isPending) return <Loading />;
  if (me.isError) {
    // A 401 is already on its way to /login.
    return toApiError(me.error).code === 'unauthenticated' ? <Loading /> : <LoadError error={me.error} onRetry={() => void me.refetch()} />;
  }
  if (!me.data.user.firstName) return <AskName />;
  return <Outlet />;
}

function RequireAdmin() {
  const me = useMe();
  if (!me.data?.isPlatformAdmin) return <Navigate to="/" replace />;
  return <Outlet />;
}

/** `/` sends each user to their place: their first business, the admin list, the staff note or sign-up. */
function Home() {
  const { data: me } = useMe();
  if (!me) return null;
  const owned = ownerMemberships(me);
  if (owned.length > 0) return <Navigate to={`/b/${owned[0].businessId}`} replace />;
  if (me.memberships.length > 0) return <StaffOnly />;
  if (me.isPlatformAdmin) return <Navigate to="/admin" replace />;
  return <Navigate to="/signup" replace />;
}

/** Moves focus to the page on navigation so keyboard and screen-reader users start at the top. */
function FocusOnNavigate() {
  const { pathname } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const main = document.getElementById('main');
    if (main && document.activeElement !== main && !main.contains(document.activeElement)) main.focus({ preventScroll: true });
    window.scrollTo?.(0, 0);
  }, [pathname]);
  return null;
}

export function App({ queryClient }: { queryClient: QueryClient }) {
  return (
    <QueryClientProvider client={queryClient}>
      <UnauthorizedRedirect queryClient={queryClient} />
      <FocusOnNavigate />
      <Routes>
        <Route element={<Shell />}>
          <Route path="/login" element={<Login />} />
          <Route element={<RequireUser />}>
            <Route path="/" element={<Home />} />
            <Route path="/signup" element={<BusinessSignup />} />
            <Route path="/b/:businessId" element={<BusinessLayout />}>
              <Route index element={<Dashboard />} />
              <Route path="program" element={<Programs />} />
              <Route path="staff" element={<Staff />} />
            </Route>
            <Route element={<RequireAdmin />}>
              <Route path="/admin" element={<AdminBusinesses />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </QueryClientProvider>
  );
}
