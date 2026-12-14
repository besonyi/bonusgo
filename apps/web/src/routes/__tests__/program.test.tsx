import { screen } from '@testing-library/react';
import ro from '../../i18n/ro.json';
import { fakeApi, me, ownerOf, renderApp } from '../../test/fakeApi';

const program = {
  stampName: 'cafea',
  stampsRequired: 10,
  rewardTextRo: 'O cafea gratuită',
  rewardTextRu: 'Бесплатный кофе',
  welcomeBonus: 1,
};

function owner() {
  return { status: 200, body: me({ memberships: [ownerOf('b1', 'Cafeneaua Albastră')] }) };
}

test('loads, edits and saves the program', async () => {
  const server = fakeApi({
    'GET /me': owner(),
    'GET /businesses/b1/program': { status: 200, body: program },
    'PUT /businesses/b1/program': ({ body }) => ({ status: 200, body }),
  });
  const { user } = renderApp('/b/b1/program');

  expect(await screen.findByLabelText(ro.program.stampName)).toHaveValue('cafea');
  const stamps = screen.getByLabelText(ro.program.stampsRequired);
  expect(stamps).toHaveValue(10);
  expect(screen.getByText('10 × cafea → O cafea gratuită')).toBeInTheDocument();

  await user.clear(stamps);
  await user.type(stamps, '8{Enter}');

  expect(await screen.findByText(ro.program.saved)).toBeInTheDocument();
  expect(screen.getByText('8 × cafea → O cafea gratuită')).toBeInTheDocument();
  const [put] = server.callsTo('PUT', '/businesses/b1/program');
  expect(put.body).toEqual({ ...program, stampsRequired: 8 });
});

test('inputs are bounded 2–20 and 0–2', async () => {
  fakeApi({ 'GET /me': owner(), 'GET /businesses/b1/program': { status: 200, body: program } });
  renderApp('/b/b1/program');

  const stamps = await screen.findByLabelText(ro.program.stampsRequired);
  expect(stamps).toHaveAttribute('min', '2');
  expect(stamps).toHaveAttribute('max', '20');
  const bonus = screen.getByLabelText(ro.program.welcomeBonus);
  expect(bonus).toHaveAttribute('min', '0');
  expect(bonus).toHaveAttribute('max', '2');
});

test('with no program yet the form is empty, not an error, and a wrong value is refused before sending', async () => {
  const server = fakeApi({ 'GET /me': owner(), 'GET /businesses/b1/program': { status: 404, body: { error: 'no_program' } } });
  const { user } = renderApp('/b/b1/program');

  const stampName = await screen.findByLabelText(ro.program.stampName);
  expect(stampName).toHaveValue('');
  expect(screen.queryByText(ro.errors.no_program)).not.toBeInTheDocument();

  await user.type(stampName, 'cafea');
  const stamps = screen.getByLabelText(ro.program.stampsRequired);
  await user.clear(stamps);
  await user.type(stamps, '25');
  await user.click(screen.getByRole('button', { name: ro.program.save }));

  expect(stamps).toHaveAttribute('aria-invalid', 'true');
  expect(stamps).toHaveAccessibleDescription(expect.stringContaining(ro.program.errors.stampsRequired));
  expect(screen.getByLabelText(ro.program.rewardTextRo)).toHaveAttribute('aria-invalid', 'true');
  expect(stamps).toHaveFocus();
  expect(server.callsTo('PUT', '/businesses/b1/program')).toHaveLength(0);
});
