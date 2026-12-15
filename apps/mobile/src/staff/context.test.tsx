import type { BusinessStatus, MeResponse } from '@bonusgo/shared';
import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { api } from '@/api/client';
import { setToken } from '@/api/credentials';
import { SessionProvider } from '@/auth/session';
import { staffBusinesses, useStaffContext, type StaffContext } from './context';

jest.mock('@/api/client', () => ({ ...jest.requireActual('@/api/client'), api: jest.fn() }));
const apiMock = jest.mocked(api);

/** One membership per status given: business b1, b2, … each with `locations` locations (l1a, l1b, …). */
function meWith(statuses: BusinessStatus[], locations = 1): MeResponse {
  return {
    user: { id: 'u1', phone: '+37369123456', firstName: 'Ion', birthday: null, locale: 'ro', qr: 'bg1:abc', memberCode: '' },
    memberships: statuses.map((businessStatus, i) => ({
      businessId: `b${i + 1}`,
      businessName: `Business ${i + 1}`,
      businessStatus,
      role: 'staff' as const,
      locations: Array.from({ length: locations }, (_, j) => ({ id: `l${i + 1}${'abc'[j]}`, address: `Address ${j + 1}` })),
    })),
    isPlatformAdmin: false,
  };
}

let staff: StaffContext;
function Probe() {
  staff = useStaffContext();
  const chosen = staff.business && staff.location ? `${staff.business.businessId}/${staff.location.id}` : '-';
  return <Text>{staff.loading ? 'loading' : `${staff.needsChoice ? 'choose' : 'ready'}|${chosen}`}</Text>;
}

async function mount(me: MeResponse) {
  apiMock.mockResolvedValue(me);
  await setToken('tok');
  return render(
    <SessionProvider>
      <Probe />
    </SessionProvider>,
  );
}

beforeEach(() => apiMock.mockReset());

test('pending businesses give no scanner', () => expect(staffBusinesses(meWith(['pending']))).toEqual([]));

test('only approved businesses count, in the order given', () => {
  const me = meWith(['approved', 'suspended', 'rejected', 'approved']);
  expect(staffBusinesses(me).map((b) => b.businessId)).toEqual(['b1', 'b4']);
  expect(staffBusinesses(null)).toEqual([]);
});

test('one business and one location is chosen automatically', async () => {
  await mount(meWith(['approved']));

  expect(await screen.findByText('ready|b1/l1a')).toBeOnTheScreen();
  expect(staff.needsChoice).toBe(false);
});

test('one business with two locations needs a choice', async () => {
  await mount(meWith(['approved'], 2));

  expect(await screen.findByText('choose|-')).toBeOnTheScreen();
});

test('two businesses need a choice, which is remembered', async () => {
  const first = await mount(meWith(['approved', 'approved']));
  expect(await screen.findByText('choose|-')).toBeOnTheScreen();
  expect(staff.needsChoice).toBe(true);

  await act(async () => staff.choose('b2', 'l2a'));
  expect(await screen.findByText('ready|b2/l2a')).toBeOnTheScreen();

  await first.unmount();
  await mount(meWith(['approved', 'approved']));
  expect(await screen.findByText('ready|b2/l2a')).toBeOnTheScreen();
  expect(staff.needsChoice).toBe(false);
});

test('a choice that is not one of the offered locations is refused', async () => {
  await mount(meWith(['approved', 'approved']));
  await screen.findByText('choose|-');

  await act(async () => staff.choose('b2', 'l1a'));

  expect(screen.getByText('choose|-')).toBeOnTheScreen();
});

test('a stored choice for a removed membership is dropped', async () => {
  const first = await mount(meWith(['approved', 'approved', 'approved']));
  await screen.findByText('choose|-');
  await act(async () => staff.choose('b3', 'l3a'));
  await screen.findByText('ready|b3/l3a');
  await first.unmount();

  // b3 is gone: the stored choice no longer points anywhere, so the user is asked again.
  const second = await mount(meWith(['approved', 'approved']));
  expect(await screen.findByText('choose|-')).toBeOnTheScreen();
  await second.unmount();

  // The dropped choice does not come back when the membership does.
  await mount(meWith(['approved', 'approved', 'approved']));
  expect(await screen.findByText('choose|-')).toBeOnTheScreen();
});

test('the choice is kept per user', async () => {
  const first = await mount(meWith(['approved', 'approved']));
  await screen.findByText('choose|-');
  await act(async () => staff.choose('b1', 'l1a'));
  await screen.findByText('ready|b1/l1a');
  await first.unmount();

  const other = meWith(['approved', 'approved']);
  other.user.id = 'u2';
  await mount(other);
  expect(await screen.findByText('choose|-')).toBeOnTheScreen();
});
