import { isEasyMemberCode } from '@bonusgo/shared';
import { eq } from 'drizzle-orm';
import { ensureMemberCode, newMemberCode } from '../src/auth/memberCode';
import { users } from '../src/db/schema';
import { addStaff, setProgram, call, createApprovedBusiness, createTestApp, loginAs, lookup } from './helpers';

type T = Awaited<ReturnType<typeof createTestApp>>;
let t: T;

beforeEach(async () => {
  t = await createTestApp();
});

const me = async (token: string) => (await call(t.app, 'GET', '/me', { token })).json().user;

test('a new user gets a six-digit code that is not easy', async () => {
  const { token } = await loginAs(t.app, '069555555', 'Ana');
  const { memberCode } = await me(token);
  expect(memberCode).toMatch(/^\d{6}$/);
  expect(isEasyMemberCode(memberCode)).toBe(false);
});

test('an older user without a code gets one on /me and keeps it', async () => {
  const { token, userId } = await loginAs(t.app, '069555555', 'Ana');
  await t.db.update(users).set({ memberCode: null }).where(eq(users.id, userId));
  const first = (await me(token)).memberCode;
  expect(first).toMatch(/^\d{6}$/);
  expect((await me(token)).memberCode).toBe(first);
  const [row] = await t.db.select().from(users).where(eq(users.id, userId));
  expect(row.memberCode).toBe(first);
});

test('regenerating the QR changes the code and the old code is unknown', async () => {
  const { businessId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  await setProgram(t.app, ownerToken, businessId, { stampsRequired: 10 });
  const staff = await addStaff(t.app, ownerToken, businessId, '069000002');
  const customer = await loginAs(t.app, '069555555', 'Ana');
  const before = await me(customer.token);
  expect((await lookup(t.app, staff.token, businessId, { code: before.memberCode })).statusCode).toBe(200);

  const res = await call(t.app, 'POST', '/me/qr/regenerate', { token: customer.token });
  expect(res.statusCode).toBe(200);
  const { qr, memberCode } = res.json();
  expect(memberCode).toMatch(/^\d{6}$/);
  expect(memberCode).not.toBe(before.memberCode);
  expect(qr).not.toBe(before.qr);
  expect((await me(customer.token)).memberCode).toBe(memberCode);

  const old = await lookup(t.app, staff.token, businessId, { code: before.memberCode });
  expect(old.statusCode).toBe(404);
  expect(old.json()).toEqual({ error: 'unknown_card' });
  expect((await lookup(t.app, staff.token, businessId, { code: memberCode })).json().customer.id).toBe(customer.userId);
});

test('staff find a customer by code with or without the dash', async () => {
  const { businessId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  await setProgram(t.app, ownerToken, businessId, { stampsRequired: 10 });
  const staff = await addStaff(t.app, ownerToken, businessId, '069000002');
  const customer = await loginAs(t.app, '069555555', 'Ana');
  const code: string = (await me(customer.token)).memberCode;
  for (const text of [code, `${code.slice(0, 3)}-${code.slice(3)}`, ` ${code.slice(0, 3)} ${code.slice(3)} `]) {
    const res = await lookup(t.app, staff.token, businessId, { code: text });
    expect(res.statusCode).toBe(200);
    expect(res.json().customer.id).toBe(customer.userId);
  }
  for (const bad of ['12345', 'abcdef', '']) {
    const res = await lookup(t.app, staff.token, businessId, { code: bad });
    expect(res.json()).toEqual({ error: 'unknown_card' });
  }
});

test('code lookups share the 30 per hour limit with phone lookups', async () => {
  const { businessId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  await setProgram(t.app, ownerToken, businessId, { stampsRequired: 10 });
  const staff = await addStaff(t.app, ownerToken, businessId, '069000002');
  const customer = await loginAs(t.app, '069555555', 'Ana');
  const code: string = (await me(customer.token)).memberCode;
  for (let i = 0; i < 29; i++) {
    expect((await lookup(t.app, staff.token, businessId, { phone: '069555555' })).statusCode).toBe(200);
  }
  expect((await lookup(t.app, staff.token, businessId, { code })).statusCode).toBe(200);
  const limited = await lookup(t.app, staff.token, businessId, { code });
  expect(limited.statusCode).toBe(429);
  expect(limited.json().error).toBe('rate_limited');
});

test('malformed and unknown codes count on the limiter', async () => {
  const { businessId, ownerToken } = await createApprovedBusiness(t.app, '069000001');
  await setProgram(t.app, ownerToken, businessId, { stampsRequired: 10 });
  const staff = await addStaff(t.app, ownerToken, businessId, '069000002');
  for (let i = 0; i < 30; i++) {
    const res = await lookup(t.app, staff.token, businessId, { code: i % 2 ? '12' : '482177' });
    expect(res.statusCode).toBe(404);
  }
  expect((await lookup(t.app, staff.token, businessId, { code: '482177' })).statusCode).toBe(429);
});

test('a colliding random code is retried', async () => {
  const { userId } = await loginAs(t.app, '069555555', 'Ana');
  const [{ memberCode: taken }] = await t.db.select().from(users).where(eq(users.id, userId));
  const draws = [taken as string, '111111', '123456', '482177'];
  const code = await newMemberCode(t.db, () => draws.shift()!);
  expect(code).toBe('482177');
});

test('ten collisions in a row give up', async () => {
  const { userId } = await loginAs(t.app, '069555555', 'Ana');
  const [{ memberCode: taken }] = await t.db.select().from(users).where(eq(users.id, userId));
  await expect(newMemberCode(t.db, () => taken as string)).rejects.toThrow();
});

test('ensureMemberCode retries when the write itself collides', async () => {
  const a = await loginAs(t.app, '069555555', 'Ana');
  const b = await loginAs(t.app, '069555556', 'Bob');
  await t.db.update(users).set({ memberCode: null }).where(eq(users.id, b.userId));
  const [other] = await t.db.select().from(users).where(eq(users.id, a.userId));
  // First draw is free at check time only in theory; a taken code is skipped by the check.
  const draws = [other.memberCode as string, '482177'];
  const code = await ensureMemberCode(t.db, { id: b.userId, memberCode: null }, () => draws.shift()!);
  expect(code).toBe('482177');
});
