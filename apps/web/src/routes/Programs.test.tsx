import { formatMdl, type Programs as ProgramsBody } from '@bonusgo/shared';
import { screen, within } from '@testing-library/react';
import ro from '../i18n/ro.json';
import { fakeApi, me, ownerOf, renderApp } from '../test/fakeApi';

const programs: ProgramsBody = {
  stamps: {
    enabled: true,
    stampName: 'cafea',
    stampsRequired: 10,
    rewardTextRo: 'Cafea gratuită',
    rewardTextRu: 'Бесплатный кофе',
    rewardTextEn: null,
    welcomeBonus: 0,
    stampPer: 'item',
  },
  discount: {
    enabled: true,
    levels: [
      { spendMinor: 100_000, percent: 3 },
      { spendMinor: 500_000, percent: 5 },
    ],
    validityMonths: 12,
  },
  points: { enabled: true, percent: 5 },
  maxBillMinor: 1_000_000,
  inkColor: null,
};

const business = { id: 'b1', name: 'Boabe Coffee', category: 'coffee', city: 'chisinau', status: 'approved', plan: 'free' };

function routes(body: ProgramsBody, role: 'owner' | 'staff' = 'owner') {
  const membership = { ...ownerOf('b1', 'Boabe Coffee'), role };
  return {
    'GET /me': { status: 200, body: me({ memberships: [membership] }) },
    'GET /businesses/b1': { status: 200, body: business },
    'GET /businesses/b1/programs': { status: 200, body },
    'PUT /businesses/b1/programs': ({ body: sent }: { body: unknown }) => ({ status: 200, body: sent }),
  };
}

const p = ro.programs;
const spendInputs = () => screen.getAllByLabelText(new RegExp(p.discount.spend));
const percentInputs = () => screen.getAllByLabelText(new RegExp(p.discount.percent));
const save = () => screen.getByRole('button', { name: p.save });

test('loads and shows all three programmes', async () => {
  fakeApi(routes(programs));
  renderApp('/b/b1/program');

  expect(await screen.findByRole('switch', { name: p.stamps.title })).toBeChecked();
  expect(screen.getByRole('switch', { name: p.discount.title })).toBeChecked();
  expect(screen.getByRole('switch', { name: p.points.title })).toBeChecked();

  expect(screen.getByLabelText(p.stamps.stampsRequired)).toHaveValue(10);
  expect(screen.getByLabelText(p.stamps.rewardTextRo)).toHaveValue('Cafea gratuită');
  expect(screen.getByLabelText(p.stamps.rewardTextEn)).toHaveValue('');
  expect(screen.getByRole('radio', { name: p.stamps.perItem })).toBeChecked();

  expect(spendInputs().map((i) => (i as HTMLInputElement).value)).toEqual(['1000', '5000']);
  expect(percentInputs().map((i) => (i as HTMLInputElement).value)).toEqual(['3', '5']);
  expect(screen.getByLabelText(p.discount.validity)).toHaveValue('12');
  expect(screen.getByLabelText(new RegExp(p.points.percent))).toHaveValue(5);
  expect(screen.getByLabelText(new RegExp(p.limits.maxBill))).toHaveValue('10000');
  expect(screen.getByRole('radio', { name: p.ink.category })).toBeChecked();
  expect(screen.getByRole('link', { name: ro.business.navProgram })).toHaveAttribute('aria-current', 'page');
});

test('adding a level beyond five is not offered', async () => {
  fakeApi(routes(programs));
  const { user } = renderApp('/b/b1/program');

  const add = await screen.findByRole('button', { name: p.discount.add });
  await user.click(add);
  expect(spendInputs()[2]).toHaveFocus();
  await user.click(add);
  await user.click(screen.getByRole('button', { name: p.discount.add }));

  expect(spendInputs()).toHaveLength(5);
  expect(screen.queryByRole('button', { name: p.discount.add })).not.toBeInTheDocument();
  expect(screen.getByText(p.discount.maxLevels.replace('{{max}}', '5'))).toBeInTheDocument();
});

test('levels out of order show an error and nothing is sent', async () => {
  const server = fakeApi(routes(programs));
  const { user } = renderApp('/b/b1/program');

  await screen.findByRole('switch', { name: p.stamps.title });
  const second = spendInputs()[1];
  await user.clear(second);
  await user.type(second, '500');
  await user.click(save());

  expect(second).toHaveAttribute('aria-invalid', 'true');
  expect(second).toHaveAccessibleDescription(expect.stringContaining(p.discount.errors.spendOrder.replace('{{previous}}', formatMdl(100_000, 'ro'))));
  expect(second).toHaveFocus();
  expect(server.callsTo('PUT', '/businesses/b1/programs')).toHaveLength(0);
});

test('saves money in bani in one request, and creates a programme switched on from nothing', async () => {
  const server = fakeApi(routes({ ...programs, points: null }));
  const { user } = renderApp('/b/b1/program');

  const pointsSwitch = await screen.findByRole('switch', { name: p.points.title });
  expect(pointsSwitch).not.toBeChecked();
  await user.click(pointsSwitch);
  const second = spendInputs()[1];
  await user.clear(second);
  await user.type(second, '5 000,5');
  const maxBill = screen.getByLabelText(new RegExp(p.limits.maxBill));
  await user.clear(maxBill);
  await user.type(maxBill, '20000');
  await user.click(save());

  expect(await screen.findByText(p.saved)).toBeInTheDocument();
  const puts = server.callsTo('PUT', '/businesses/b1/programs');
  expect(puts).toHaveLength(1);
  expect(puts[0].body).toEqual({
    ...programs,
    discount: { ...programs.discount, levels: [programs.discount!.levels[0], { spendMinor: 500_050, percent: 5 }] },
    points: { enabled: true, percent: 5 },
    maxBillMinor: 2_000_000,
  });
});

test('switching a programme off sends it with enabled false', async () => {
  const server = fakeApi(routes({ ...programs, points: null }));
  const { user } = renderApp('/b/b1/program');

  await user.click(await screen.findByRole('switch', { name: p.discount.title }));
  expect(screen.queryByRole('button', { name: p.discount.add })).not.toBeInTheDocument();
  await user.click(save());

  expect(await screen.findByText(p.saved)).toBeInTheDocument();
  const [put] = server.callsTo('PUT', '/businesses/b1/programs');
  expect(put.body).toEqual({ ...programs, discount: { ...programs.discount, enabled: false }, points: null });
});

test('a refused save shows the server error', async () => {
  fakeApi({ ...routes(programs), 'PUT /businesses/b1/programs': { status: 403, body: { error: 'forbidden' } } });
  const { user } = renderApp('/b/b1/program');

  await screen.findByRole('switch', { name: p.stamps.title });
  await user.click(save());

  expect(await screen.findByRole('alert')).toHaveTextContent(ro.errors.forbidden);
});

test('the preview follows the chosen ink colour', async () => {
  fakeApi(routes(programs));
  const { user } = renderApp('/b/b1/program');

  const preview = await screen.findByRole('region', { name: p.preview.title });
  // No ink chosen: the category's colour (coffee).
  expect(preview.style.getPropertyValue('--ink')).toBe('#7A4A2B');
  expect(within(preview).getByText('Boabe Coffee')).toBeInTheDocument();

  await user.click(screen.getByRole('radio', { name: p.ink.names.blue }));
  expect(preview.style.getPropertyValue('--ink')).toBe('#2F4BA8');
});

test('staff see the page without save', async () => {
  const server = fakeApi(routes(programs, 'staff'));
  renderApp('/b/b1/program');

  expect(await screen.findByRole('switch', { name: p.stamps.title })).toBeDisabled();
  expect(screen.getByText(p.readOnly)).toBeInTheDocument();
  expect(screen.getByLabelText(p.stamps.stampsRequired)).toBeDisabled();
  expect(spendInputs()[0]).toBeDisabled();
  expect(screen.queryByRole('button', { name: p.save })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: p.discount.add })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: ro.business.navStaff })).not.toBeInTheDocument();
  expect(server.callsTo('PUT', '/businesses/b1/programs')).toHaveLength(0);
});

test('a welcome bonus that would fill the card on the first visit is refused on its field (M1)', async () => {
  const server = fakeApi(routes(programs));
  const { user } = renderApp('/b/b1/program');

  const required = await screen.findByLabelText(p.stamps.stampsRequired);
  await user.clear(required);
  await user.type(required, '3');
  const bonus = screen.getByLabelText(p.stamps.welcomeBonus);
  await user.clear(bonus);
  await user.type(bonus, '2');
  await user.click(save());

  expect(bonus).toHaveAttribute('aria-invalid', 'true');
  expect(bonus).toHaveAccessibleDescription(
    expect.stringContaining(p.stamps.welcomeBonusTooHigh.replace('{{required}}', '3').replace('{{max}}', '1')),
  );
  expect(server.callsTo('PUT', '/businesses/b1/programs')).toHaveLength(0);
});
