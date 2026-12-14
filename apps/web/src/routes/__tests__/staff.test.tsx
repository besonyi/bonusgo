import type { StaffMember } from '@bonusgo/shared';
import { screen, within } from '@testing-library/react';
import ro from '../../i18n/ro.json';
import { fakeApi, me, ownerOf, renderApp } from '../../test/fakeApi';

const ownerRow: StaffMember = { id: 'm0', phone: '+37369123456', firstName: 'Ana', role: 'owner', accepted: true };
const maria: StaffMember = { id: 'm1', phone: '+37369111222', firstName: 'Maria', role: 'staff', accepted: true };

test('invites by phone, lists the state and removes after confirming', async () => {
  let staff = [ownerRow, maria];
  const server = fakeApi({
    'GET /me': { status: 200, body: me({ memberships: [ownerOf('b1', 'Cafeneaua Albastră')] }) },
    'GET /businesses/b1/staff': () => ({ status: 200, body: staff }),
    'POST /businesses/b1/staff': () => {
      const invited: StaffMember = { id: 'm2', phone: '+37369333444', firstName: null, role: 'staff', accepted: false };
      staff = [...staff, invited];
      return { status: 201, body: invited };
    },
    'DELETE /businesses/b1/staff/m1': () => {
      staff = staff.filter((s) => s.id !== 'm1');
      return { status: 204 };
    },
  });
  const { user } = renderApp('/b/b1/staff');

  const owner = await screen.findByRole('listitem', { name: /Ana/ });
  expect(within(owner).getByText(ro.staff.owner)).toBeInTheDocument();
  expect(within(owner).queryByRole('button')).not.toBeInTheDocument();
  expect(within(screen.getByRole('listitem', { name: /Maria/ })).getByText(ro.staff.accepted)).toBeInTheDocument();

  await user.type(screen.getByLabelText(ro.staff.phoneLabel), '069 333 444{Enter}');
  expect(await screen.findByText('+37369333444 e în echipă.')).toBeInTheDocument();
  expect(server.callsTo('POST', '/businesses/b1/staff')[0].body).toEqual({ phone: '069 333 444' });
  expect(within(screen.getByRole('listitem', { name: /\+37369333444/ })).getByText(ro.staff.pending)).toBeInTheDocument();
  expect(screen.getByLabelText(ro.staff.phoneLabel)).toHaveValue('');

  const row = screen.getByRole('listitem', { name: /Maria/ });
  await user.click(within(row).getByRole('button', { name: ro.staff.remove }));
  expect(server.callsTo('DELETE', '/businesses/b1/staff/m1')).toHaveLength(0);
  await user.click(within(row).getByRole('button', { name: ro.staff.removeYes }));

  expect(await screen.findByText('Maria nu mai e în echipă.')).toBeInTheDocument();
  expect(screen.queryByRole('listitem', { name: /Maria/ })).not.toBeInTheDocument();
  expect(server.callsTo('DELETE', '/businesses/b1/staff/m1')).toHaveLength(1);
});

test('an invalid phone is a field error', async () => {
  fakeApi({
    'GET /me': { status: 200, body: me({ memberships: [ownerOf('b1', 'Cafeneaua Albastră')] }) },
    'GET /businesses/b1/staff': { status: 200, body: [ownerRow] },
    'POST /businesses/b1/staff': { status: 400, body: { error: 'invalid_phone' } },
  });
  const { user } = renderApp('/b/b1/staff');

  const phone = await screen.findByLabelText(ro.staff.phoneLabel);
  await user.type(phone, '12{Enter}');

  expect(await screen.findByText(ro.errors.invalid_phone)).toBeInTheDocument();
  expect(phone).toHaveAttribute('aria-invalid', 'true');
  expect(phone).toHaveAccessibleDescription(expect.stringContaining(ro.errors.invalid_phone));
  expect(phone).toHaveFocus();
});

test.each(['pending', 'rejected'] as const)('a %s business lists staff but explains that inviting waits for approval', async (status) => {
  const server = fakeApi({
    'GET /me': { status: 200, body: me({ memberships: [ownerOf('b1', 'Cafeneaua Albastră', status)] }) },
    'GET /businesses/b1/staff': { status: 200, body: [ownerRow] },
  });
  renderApp('/b/b1/staff');

  expect(await screen.findByRole('listitem', { name: /Ana/ })).toBeInTheDocument();
  expect(screen.getByText(ro.staff.notApproved)).toBeInTheDocument();
  expect(screen.queryByLabelText(ro.staff.phoneLabel)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: ro.staff.invite })).not.toBeInTheDocument();
  // The empty-list hint points at the form, which is not there.
  expect(screen.queryByText(ro.staff.empty)).not.toBeInTheDocument();
  expect(server.callsTo('POST', '/businesses/b1/staff')).toHaveLength(0);
});

test('too many invites shows the wait', async () => {
  fakeApi({
    'GET /me': { status: 200, body: me({ memberships: [ownerOf('b1', 'Cafeneaua Albastră')] }) },
    'GET /businesses/b1/staff': { status: 200, body: [ownerRow] },
    'POST /businesses/b1/staff': { status: 429, body: { error: 'rate_limited', retryAfterSeconds: 120 } },
  });
  const { user } = renderApp('/b/b1/staff');

  await user.type(await screen.findByLabelText(ro.staff.phoneLabel), '069 333 444{Enter}');

  expect(await screen.findByText(`${ro.errors.rate_limited} Poți încerca din nou peste 120 s.`)).toBeInTheDocument();
});
