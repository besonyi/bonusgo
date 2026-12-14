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

export const testConfig: Config = {
  databaseUrl: testUrl,
  defaultCountry: 'MD',
  smsAllowedPrefixes: ['+373'],
  smsDailyCap: 500,
  platformAdminPhones: [],
  webOrigin: 'http://localhost:5173',
  sessionDays: 180,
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
  method: 'GET' | 'POST' | 'PATCH',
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
