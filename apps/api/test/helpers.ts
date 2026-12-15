import { randomUUID } from 'node:crypto';
import { getTableName, sql } from 'drizzle-orm';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { buildApp } from '../src/app';
import type { AdminAlerter, SmsProvider } from '../src/auth/sms';
import type { Clock } from '../src/clock';
import type { Config } from '../src/config';
import { createDb, type Db } from '../src/db/client';
import { allTables } from '../src/db/schema';

export class FakeClock implements Clock {
  constructor(private current = new Date('2026-12-14T10:00:00Z')) {}
  now(): Date {
    return new Date(this.current);
  }
  advance(seconds: number): void {
    this.current = new Date(this.current.getTime() + seconds * 1000);
  }
}

export class FakeSms implements SmsProvider {
  sent: { phone: string; code: string }[] = [];
  async send(phone: string, text: string): Promise<void> {
    this.sent.push({ phone, code: /(?<!\d)\d{6}(?!\d)/.exec(text)?.[0] ?? '' });
  }
}

export class FakeAlerter implements AdminAlerter {
  alerts: string[] = [];
  async alert(message: string): Promise<void> {
    this.alerts.push(message);
  }
}

const testUrl =
  process.env.TEST_DATABASE_URL ?? 'postgres://bonusgo:bonusgo@127.0.0.1:5432/bonusgo_test';

export const TEST_ADMIN_PHONE = '+37369990000';

export const testConfig: Config = {
  databaseUrl: testUrl,
  defaultCountry: 'MD',
  smsAllowedPrefixes: ['+373'],
  smsDailyCap: 500,
  platformAdminPhones: [TEST_ADMIN_PHONE],
  webOrigin: 'http://localhost:5173',
  sessionDays: 180,
  stampCooldownSeconds: 120,
  trustProxy: false,
};

const DEFAULT_DEVICE = '11111111-1111-4111-8111-111111111111';

const open: FastifyInstance[] = [];
afterAll(async () => {
  await Promise.all(open.splice(0).map((a) => a.close()));
});

// One connection pool per app; closed with the app after each test file.
export async function createTestApp(overrides: Partial<Config> = {}): Promise<{
  app: FastifyInstance;
  db: Db;
  clock: FakeClock;
  sms: FakeSms;
  alerter: FakeAlerter;
  req: (phone: string, opts?: { device?: string; ip?: string }) => Promise<LightMyRequestResponse>;
}> {
  const { db, close } = createDb(testUrl);
  const names = allTables.map((t) => sql.identifier(getTableName(t)));
  await db.execute(sql`truncate table ${sql.join(names, sql`, `)} restart identity cascade`);
  const clock = new FakeClock();
  const sms = new FakeSms();
  const alerter = new FakeAlerter();
  const app = buildApp({ db, clock, sms, alerter, config: { ...testConfig, ...overrides } });
  open.push(app);
  app.addHook('onClose', async () => {
    await close();
  });
  await app.ready();
  const req = (phone: string, opts: { device?: string; ip?: string } = {}) =>
    app.inject({
      method: 'POST',
      url: '/auth/request-code',
      payload: { phone },
      headers: { 'x-device-id': opts.device ?? DEFAULT_DEVICE },
      remoteAddress: opts.ip ?? '10.0.0.1',
    });
  return { app, db, clock, sms, alerter, req };
}

let loginCounter = 0;

export function call(
  app: FastifyInstance,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  opts: { token?: string; payload?: unknown; headers?: Record<string, string> } = {},
): Promise<LightMyRequestResponse> {
  return app.inject({
    method,
    url,
    payload: opts.payload as object | undefined,
    headers: {
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      ...opts.headers,
    },
  });
}

export function verifyCode(
  app: FastifyInstance,
  phone: string,
  code: string,
  opts: { client?: 'app' | 'web'; device?: string } = {},
): Promise<LightMyRequestResponse> {
  return app.inject({
    method: 'POST',
    url: '/auth/verify',
    payload: { phone, code, client: opts.client ?? 'app' },
    headers: { 'x-device-id': opts.device ?? DEFAULT_DEVICE },
    remoteAddress: '10.0.0.1',
  });
}

/**
 * Logs a user in through request-code and verify, then sets the name. Every call uses its
 * own device id and IP so it never trips the SMS limits of other tests in the same file.
 */
export async function loginAs(
  app: FastifyInstance,
  phone: string,
  firstName?: string,
): Promise<{ token: string; userId: string }> {
  const n = ++loginCounter;
  const device = randomUUID();
  const ip = `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
  const res = await app.inject({
    method: 'POST',
    url: '/auth/request-code',
    payload: { phone },
    headers: { 'x-device-id': device },
    remoteAddress: ip,
  });
  if (res.statusCode !== 204) throw new Error(`request-code failed: ${res.body}`);
  const sms = (app.deps.sms as FakeSms).sent;
  const code = sms[sms.length - 1].code;
  const verified = await app.inject({
    method: 'POST',
    url: '/auth/verify',
    payload: { phone, code, client: 'app' },
    headers: { 'x-device-id': device },
    remoteAddress: ip,
  });
  if (verified.statusCode !== 200) throw new Error(`verify failed: ${verified.body}`);
  const { token } = verified.json();
  if (firstName) {
    const patched = await call(app, 'PATCH', '/me', { token, payload: { firstName } });
    if (patched.statusCode !== 200) throw new Error(`PATCH /me failed: ${patched.body}`);
  }
  const me = await call(app, 'GET', '/me', { token });
  return { token, userId: me.json().user.id };
}

const adminTokens = new WeakMap<FastifyInstance, Promise<string>>();

/**
 * Signs a business up and approves it through the real routes. The platform admin is the
 * test config's admin phone; its login is reused within one app so the phone's SMS limit
 * is not used up.
 */
export async function createApprovedBusiness(
  app: FastifyInstance,
  ownerPhone: string,
): Promise<{ businessId: string; locationId: string; ownerToken: string }> {
  let admin = adminTokens.get(app);
  if (!admin) {
    admin = loginAs(app, TEST_ADMIN_PHONE, 'Admin').then((a) => a.token);
    adminTokens.set(app, admin);
  }
  const { token: ownerToken } = await loginAs(app, ownerPhone, 'Owner');
  const created = await call(app, 'POST', '/businesses', {
    token: ownerToken,
    payload: {
      name: 'Cafeneaua Test',
      category: 'coffee',
      city: 'chisinau',
      ownerName: 'Owner',
      email: 'owner@example.com',
      address: 'Str. Test 1',
    },
  });
  if (created.statusCode !== 201) throw new Error(`sign-up failed: ${created.body}`);
  const businessId: string = created.json().id;
  const approved = await call(app, 'POST', `/admin/businesses/${businessId}/approve`, { token: await admin });
  if (approved.statusCode !== 200) throw new Error(`approve failed: ${approved.body}`);
  const me = await call(app, 'GET', '/me', { token: ownerToken });
  const membership = me.json().memberships.find((m: { businessId: string }) => m.businessId === businessId);
  return { businessId, locationId: membership.locations[0].id, ownerToken };
}

export const DEFAULT_PROGRAM = {
  stampName: 'cafea',
  stampsRequired: 10,
  rewardTextRo: 'O cafea gratuită',
  rewardTextRu: 'Бесплатный кофе',
  welcomeBonus: 0,
};

/**
 * Invites a phone as staff through the real route, then logs that user in, which accepts the
 * invite. Returns the staff user's token and id and the membership id (for removal).
 */
export async function addStaff(
  app: FastifyInstance,
  ownerToken: string,
  businessId: string,
  phone: string,
  firstName = 'Staff',
): Promise<{ token: string; userId: string; membershipId: string }> {
  const invited = await call(app, 'POST', `/businesses/${businessId}/staff`, { token: ownerToken, payload: { phone } });
  if (invited.statusCode !== 201) throw new Error(`invite failed: ${invited.body}`);
  const { token, userId } = await loginAs(app, phone, firstName);
  return { token, userId, membershipId: invited.json().id };
}

/** POST /businesses/:id/lookup */
export function lookup(app: FastifyInstance, token: string, businessId: string, body: unknown): Promise<LightMyRequestResponse> {
  return call(app, 'POST', `/businesses/${businessId}/lookup`, { token, payload: body });
}

/** POST /businesses/:id/stamps; a fresh idempotency key unless the body gives one. */
export function stamp(
  app: FastifyInstance,
  token: string,
  businessId: string,
  body: { customerId: string; locationId: string; amount?: unknown; idempotencyKey?: string },
): Promise<LightMyRequestResponse> {
  return call(app, 'POST', `/businesses/${businessId}/stamps`, {
    token,
    payload: { amount: 1, idempotencyKey: randomUUID(), ...body },
  });
}

/** POST /businesses/:id/redemptions; a fresh idempotency key unless the body gives one. */
export function redeem(
  app: FastifyInstance,
  token: string,
  businessId: string,
  body: { customerId: string; locationId: string; idempotencyKey?: string },
): Promise<LightMyRequestResponse> {
  return call(app, 'POST', `/businesses/${businessId}/redemptions`, {
    token,
    payload: { idempotencyKey: randomUUID(), ...body },
  });
}

/** POST /businesses/:id/events/:eventId/undo */
export function undo(app: FastifyInstance, token: string, businessId: string, eventId: string): Promise<LightMyRequestResponse> {
  return call(app, 'POST', `/businesses/${businessId}/events/${eventId}/undo`, { token });
}

/** Sets the stamp card of a business through the real route. */
export async function setProgram(
  app: FastifyInstance,
  ownerToken: string,
  businessId: string,
  program: Partial<typeof DEFAULT_PROGRAM> = {},
): Promise<typeof DEFAULT_PROGRAM> {
  const res = await call(app, 'PUT', `/businesses/${businessId}/program`, {
    token: ownerToken,
    payload: { ...DEFAULT_PROGRAM, ...program },
  });
  if (res.statusCode !== 200) throw new Error(`set program failed: ${res.body}`);
  return res.json();
}
