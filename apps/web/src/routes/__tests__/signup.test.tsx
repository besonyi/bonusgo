import { screen, within } from '@testing-library/react';
import ro from '../../i18n/ro.json';
import { fakeApi, me, ownerOf, renderApp } from '../../test/fakeApi';

async function fillForm(user: ReturnType<typeof renderApp>['user']) {
  await user.type(await screen.findByLabelText(ro.signup.name), 'Cafeneaua Albastră');
  await user.selectOptions(screen.getByLabelText(ro.signup.category), ro.categories.coffee);
  await user.type(screen.getByLabelText(ro.signup.ownerName), 'Ana Popescu');
  await user.type(screen.getByLabelText(ro.signup.email), 'ana@example.md');
  await user.type(screen.getByLabelText(ro.signup.address), 'str. Ștefan cel Mare 1');
}

test('submits the form and shows the pending banner', async () => {
  let current = me();
  const server = fakeApi({
    'GET /me': () => ({ status: 200, body: current }),
    'POST /businesses': () => {
      current = me({ memberships: [ownerOf('b1', 'Cafeneaua Albastră', 'pending')] });
      return { status: 201, body: { id: 'b1', name: 'Cafeneaua Albastră', category: 'coffee', city: 'chisinau', status: 'pending', plan: 'free' } };
    },
    'GET /businesses/b1/programs': { status: 200, body: { stamps: null, discount: null, points: null, maxBillMinor: 1_000_000, inkColor: null } },
  });
  const { user, location } = renderApp('/');

  expect(await screen.findByRole('heading', { name: ro.signup.title })).toBeInTheDocument();
  await fillForm(user);
  await user.click(screen.getByRole('button', { name: ro.signup.submit }));

  expect(await screen.findByText(ro.status.pendingTitle)).toBeInTheDocument();
  expect(screen.getByText(ro.status.pendingBody)).toBeInTheDocument();
  expect(location()).toBe('/b/b1');
  const [post] = server.callsTo('POST', '/businesses');
  expect(post.body).toEqual({
    name: 'Cafeneaua Albastră',
    category: 'coffee',
    city: 'chisinau',
    ownerName: 'Ana Popescu',
    email: 'ana@example.md',
    address: 'str. Ștefan cel Mare 1',
  });
  expect(post.credentials).toBe('include');
});

test('shows field errors for validation', async () => {
  const server = fakeApi({
    'GET /me': { status: 200, body: me() },
    'POST /businesses': { status: 400, body: { error: 'validation' } },
  });
  const { user } = renderApp('/signup');

  // Checked in the browser first: nothing is sent, each wrong field says why, focus goes to the first.
  await user.click(await screen.findByRole('button', { name: ro.signup.submit }));
  const name = screen.getByLabelText(ro.signup.name);
  expect(name).toHaveAttribute('aria-invalid', 'true');
  expect(name).toHaveAccessibleDescription(expect.stringContaining(ro.signup.errors.name));
  expect(name).toHaveFocus();
  expect(screen.getByLabelText(ro.signup.category)).toHaveAccessibleDescription(ro.signup.errors.category);
  expect(screen.getByLabelText(ro.signup.email)).toHaveAccessibleDescription(expect.stringContaining(ro.signup.errors.email));
  expect(server.callsTo('POST', '/businesses')).toHaveLength(0);

  // The server's verdict is shown when the browser had nothing to object to.
  await fillForm(user);
  await user.click(screen.getByRole('button', { name: ro.signup.submit }));
  expect(within(await screen.findByRole('alert')).getByText(ro.errors.validation)).toBeInTheDocument();
  expect(server.callsTo('POST', '/businesses')).toHaveLength(1);
});
