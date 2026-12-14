import { getTableName, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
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
    this.sent.push({ phone, code: text.replace(/\D/g, '') });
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
};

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
  return { app, db, clock, sms, alerter };
}
