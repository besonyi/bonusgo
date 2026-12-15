import type { AdminBusiness } from '@bonusgo/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { i18n, setLanguage } from '../../i18n';
import ro from '../../i18n/ro.json';
import { fakeApi, me, renderApp } from '../../test/fakeApi';

function business(id: string, name: string): AdminBusiness {
  return {
    id,
    name,
    category: 'coffee',
    city: 'chisinau',
    status: 'pending',
    plan: 'free',
    ownerName: 'Ana Popescu',
    email: `${id}@example.md`,
    ownerPhone: '+37369123456',
    createdAt: '2026-12-13T09:30:00.000Z',
  };
}

const pending = [business('b1', 'Cafeneaua Albastră'), business('b2', 'Frizeria Nouă')];

function row(name: string) {
  return screen.getByRole('article', { name });
}

test('approve removes the row', async () => {
  let answer: (reply: { status: number; body?: unknown }) => void = () => {};
  const server = fakeApi({
    'GET /me': { status: 200, body: me({ isPlatformAdmin: true }) },
    'GET /admin/businesses?status=pending': () =>
      server.callsTo('POST', '/admin/businesses/b1/approve').length ? { status: 200, body: pending.slice(1) } : { status: 200, body: pending },
    'POST /admin/businesses/b1/approve': () => new Promise((resolve) => (answer = resolve)),
  });
  const { user } = renderApp('/admin');

  await screen.findByRole('article', { name: 'Cafeneaua Albastră' });
  const first = row('Cafeneaua Albastră');
  expect(within(first).getByText('Ana Popescu')).toBeInTheDocument();
  expect(within(first).getByText('+37369123456')).toBeInTheDocument();
  expect(within(first).getByText('b1@example.md')).toBeInTheDocument();
  expect(within(first).getByText(ro.categories.coffee)).toBeInTheDocument();

  await user.click(within(first).getByRole('button', { name: ro.admin.approve }));

  // Gone before the server has answered.
  await waitFor(() => expect(screen.queryByRole('article', { name: 'Cafeneaua Albastră' })).not.toBeInTheDocument());
  expect(server.callsTo('POST', '/admin/businesses/b1/approve')).toHaveLength(1);
  answer({ status: 200, body: { ...pending[0], status: 'approved' } });

  expect(await screen.findByText('Cafeneaua Albastră a fost aprobată.')).toBeInTheDocument();
  expect(screen.queryByRole('article', { name: 'Cafeneaua Albastră' })).not.toBeInTheDocument();
  expect(row('Frizeria Nouă')).toBeInTheDocument();
});

test('a failed approval puts the row back and says why', async () => {
  fakeApi({
    'GET /me': { status: 200, body: me({ isPlatformAdmin: true }) },
    'GET /admin/businesses?status=pending': { status: 200, body: pending },
    'POST /admin/businesses/b1/approve': { status: 500, body: { error: 'internal' } },
  });
  const { user } = renderApp('/admin');

  await user.click(within(await screen.findByRole('article', { name: 'Cafeneaua Albastră' })).getByRole('button', { name: ro.admin.approve }));

  expect(await screen.findByRole('alert')).toHaveTextContent(ro.errors.internal);
  expect(row('Cafeneaua Albastră')).toBeInTheDocument();
});

test('reject asks for confirmation first', async () => {
  const server = fakeApi({
    'GET /me': { status: 200, body: me({ isPlatformAdmin: true }) },
    'GET /admin/businesses?status=pending': { status: 200, body: pending },
    'POST /admin/businesses/b2/reject': { status: 200, body: { ...pending[1], status: 'rejected' } },
  });
  server.routes['GET /admin/businesses?status=pending'] = () =>
    ({ status: 200, body: server.callsTo('POST', '/admin/businesses/b2/reject').length ? pending.slice(0, 1) : pending });
  const { user } = renderApp('/admin');

  const second = await screen.findByRole('article', { name: 'Frizeria Nouă' });
  await user.click(within(second).getByRole('button', { name: ro.admin.reject }));
  expect(server.callsTo('POST', '/admin/businesses/b2/reject')).toHaveLength(0);
  await user.click(within(second).getByRole('button', { name: ro.common.cancel }));
  expect(row('Frizeria Nouă')).toBeInTheDocument();

  await user.click(within(second).getByRole('button', { name: ro.admin.reject }));
  await user.click(within(second).getByRole('button', { name: ro.admin.rejectYes }));

  await waitFor(() => expect(screen.queryByRole('article', { name: 'Frizeria Nouă' })).not.toBeInTheDocument());
  expect(server.callsTo('POST', '/admin/businesses/b2/reject')).toHaveLength(1);
});

test('non-admin sees no admin page', async () => {
  const server = fakeApi({ 'GET /me': { status: 200, body: me({ isPlatformAdmin: false }) } });
  const { location } = renderApp('/admin');

  expect(await screen.findByRole('heading', { name: ro.signup.title })).toBeInTheDocument();
  expect(location()).toBe('/signup');
  expect(screen.queryByRole('heading', { name: ro.admin.title })).not.toBeInTheDocument();
  expect(server.calls.filter((c) => c.path.startsWith('/admin'))).toHaveLength(0);
});

test('the registration date follows the language: day-month-year with English month names in English', async () => {
  fakeApi({
    'GET /me': { status: 200, body: me({ isPlatformAdmin: true }) },
    'GET /admin/businesses?status=pending': { status: 200, body: pending },
  });
  await setLanguage('en');
  try {
    renderApp('/admin');
    await screen.findByRole('article', { name: 'Cafeneaua Albastră' });
    expect(within(row('Cafeneaua Albastră')).getByText(/^13 Dec 2026/)).toBeInTheDocument();
  } finally {
    await i18n.changeLanguage('ro');
  }
});
