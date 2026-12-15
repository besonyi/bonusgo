import { createHash, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { createServer } from 'node:http';
import { createTestApp } from './helpers';
import { LoggingAdminAlerter } from '../src/auth/sms';
import { otpCodes, smsDaily, users } from '../src/db/schema';

type T = Awaited<ReturnType<typeof createTestApp>>;
const device = () => randomUUID();
const phoneN = (i: number) => `069${String(100000 + i)}`;

let t: T;
const req = (phone: string, opts: { device?: string; ip?: string } = {}) => t.req(phone, opts);

beforeEach(async () => {
  t = await createTestApp();
});

test('sends one 6-digit code and stores only its hash', async () => {
  expect((await req('069123456')).statusCode).toBe(204);
  expect(t.sms.sent).toHaveLength(1);
  expect(t.sms.sent[0]).toMatchObject({ phone: '+37369123456', code: expect.stringMatching(/^\d{6}$/) });
  const [row] = await t.db.select().from(otpCodes);
  expect(row.codeHash).toBe(createHash('sha256').update(t.sms.sent[0].code).digest('hex'));
  expect(row.phone).toBe('+37369123456');
  expect(row.expiresAt.getTime() - t.clock.now().getTime()).toBe(5 * 60 * 1000);
});

test('the SMS text is "BonusGo: <code>"', async () => {
  const texts: string[] = [];
  t.sms.send = async (_p, text) => void texts.push(text);
  await req('069123456');
  expect(texts[0]).toMatch(/^BonusGo: \d{6}$/);
});

test.each([
  ['ro', /^BonusGo: \d{6}$/],
  ['ru', /^BonusGo: код \d{6}$/],
  ['en', /^BonusGo: code \d{6}$/],
] as const)('a user whose locale is %s gets the SMS text in that language', async (locale, text) => {
  await t.db.insert(users).values({ phone: '+37369123456', locale, qrToken: `qr-${locale}` });
  const texts: string[] = [];
  t.sms.send = async (_p, body) => void texts.push(body);
  await req('069123456');
  expect(texts[0]).toMatch(text);
});

test('a phone with no user yet gets the SMS in the language the app sends', async () => {
  const texts: string[] = [];
  t.sms.send = async (_p, body) => void texts.push(body);
  const res = await t.app.inject({
    method: 'POST',
    url: '/auth/request-code',
    payload: { phone: '069123456', locale: 'ru' },
    headers: { 'x-device-id': device() },
    remoteAddress: '10.0.0.1',
  });
  expect(res.statusCode).toBe(204);
  expect(texts[0]).toMatch(/^BonusGo: код \d{6}$/);
});

test('the locale in the request beats the stored one, and an unknown locale is refused', async () => {
  await t.db.insert(users).values({ phone: '+37369123456', locale: 'ru', qrToken: 'qr-x' });
  const texts: string[] = [];
  t.sms.send = async (_p, body) => void texts.push(body);
  const send = (locale: string) =>
    t.app.inject({
      method: 'POST',
      url: '/auth/request-code',
      payload: { phone: '069123456', locale },
      headers: { 'x-device-id': device() },
      remoteAddress: '10.0.0.1',
    });
  expect((await send('en')).statusCode).toBe(204);
  expect(texts[0]).toMatch(/^BonusGo: code \d{6}$/);
  const bad = await send('fr');
  expect(bad.statusCode).toBe(400);
  expect(bad.json()).toEqual({ error: 'validation' });
});

test('invalid phone', async () => {
  const res = await req('abc');
  expect(res.statusCode).toBe(400);
  expect(res.json()).toEqual({ error: 'invalid_phone' });
});

test('missing or malformed device id is a validation error', async () => {
  const res = await t.app.inject({
    method: 'POST',
    url: '/auth/request-code',
    payload: { phone: '069123456' },
    headers: { 'x-device-id': 'not-a-uuid' },
  });
  expect(res.statusCode).toBe(400);
  expect(res.json()).toEqual({ error: 'validation' });
  const res2 = await t.app.inject({ method: 'POST', url: '/auth/request-code', payload: { phone: '069123456' } });
  expect(res2.json()).toEqual({ error: 'validation' });
});

test('prefix not on the allow-list', async () => {
  const res = await req('+40721234567');
  expect(res.statusCode).toBe(403);
  expect(res.json()).toEqual({ error: 'country_not_allowed' });
  expect(t.sms.sent).toHaveLength(0);
});

test('4th code for one phone inside 10 minutes is refused', async () => {
  for (let i = 0; i < 3; i++) expect((await req('069123456', { device: device() })).statusCode).toBe(204);
  const res = await req('069123456', { device: device() });
  expect(res.statusCode).toBe(429);
  expect(res.json()).toEqual({ error: 'rate_limited', retryAfterSeconds: 600 });
  expect(t.sms.sent).toHaveLength(3);
  t.clock.advance(601);
  expect((await req('069123456', { device: device() })).statusCode).toBe(204);
});

test('retryAfterSeconds counts down to when the oldest code leaves the window', async () => {
  await req('069123456');
  t.clock.advance(100);
  await req('069123456');
  await req('069123456');
  t.clock.advance(50);
  const res = await req('069123456');
  expect(res.json().retryAfterSeconds).toBe(450);
});

test('6th code for one phone inside 24 hours is refused', async () => {
  for (let i = 0; i < 5; i++) {
    expect((await req('069123456', { device: device() })).statusCode).toBe(204);
    t.clock.advance(11 * 60);
  }
  const res = await req('069123456', { device: device() });
  expect(res.statusCode).toBe(429);
  // oldest of the 5 was created 55 minutes ago
  expect(res.json()).toEqual({ error: 'rate_limited', retryAfterSeconds: 24 * 3600 - 55 * 60 });
});

test('11th code from one device inside 24 hours is refused', async () => {
  const d = device();
  for (let i = 0; i < 10; i++) expect((await req(phoneN(i), { device: d })).statusCode).toBe(204);
  const res = await req(phoneN(10), { device: d });
  expect(res.statusCode).toBe(429);
  expect(res.json().retryAfterSeconds).toBeGreaterThan(0);
});

test('31st code from one IP inside 1 hour is refused', async () => {
  for (let i = 0; i < 30; i++) {
    expect((await req(phoneN(i), { device: device(), ip: '10.1.2.3' })).statusCode).toBe(204);
  }
  const res = await req(phoneN(30), { device: device(), ip: '10.1.2.3' });
  expect(res.statusCode).toBe(429);
  expect(res.json()).toEqual({ error: 'rate_limited', retryAfterSeconds: 3600 });
  expect((await req(phoneN(30), { device: device(), ip: '10.9.9.9' })).statusCode).toBe(204);
});

test('simultaneous requests for one phone cannot exceed the limit', async () => {
  const results = await Promise.all(
    Array.from({ length: 8 }, (_, i) => req('069123456', { device: device(), ip: `10.2.0.${i + 1}` })),
  );
  const codes = results.map((r) => r.statusCode).sort();
  expect(codes).toEqual([204, 204, 204, 429, 429, 429, 429, 429]);
  expect(t.sms.sent).toHaveLength(3);
});

describe('daily cap', () => {
  test('refuses and alerts once', async () => {
    const c = await createTestApp({ smsDailyCap: 2 });
    await c.req('069111111');
    await c.req('069222222');
    const res = await c.req('069333333');
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ error: 'sms_cap_reached' });
    await c.req('069444444');
    expect(c.alerter.alerts).toHaveLength(1);
    expect(c.sms.sent).toHaveLength(2);
    expect(await c.db.select().from(otpCodes)).toHaveLength(2);
    const [day] = await c.db.select().from(smsDaily);
    expect(day).toMatchObject({ day: '2026-12-14', count: 2 });
    expect(day.alertedAt).not.toBeNull();
  });

  test('the alert is remembered in the database, and a new day alerts again', async () => {
    const c = await createTestApp({ smsDailyCap: 1 });
    await c.req('069111111');
    await c.req('069222222');
    expect(c.alerter.alerts).toHaveLength(1);
    // a restarted process has no memory but the database
    c.alerter.alerts.length = 0;
    await c.req('069333333');
    expect(c.alerter.alerts).toHaveLength(0);
    c.clock.advance(24 * 3600);
    await c.req('069111111');
    await c.req('069222222');
    expect(c.alerter.alerts).toHaveLength(1);
  });

  test('the day is the calendar day in Europe/Chisinau', async () => {
    const c = await createTestApp();
    c.clock.advance(13 * 3600 + 30 * 60); // 23:30 UTC = 01:30 on the 15th in Chisinau (UTC+2)
    await c.req('069111111');
    expect((await c.db.select().from(smsDaily))[0].day).toBe('2026-12-15');
  });

  test('simultaneous requests cannot exceed the cap', async () => {
    const c = await createTestApp({ smsDailyCap: 5 });
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => c.req(phoneN(i), { device: device(), ip: `10.3.0.${i + 1}` })),
    );
    expect(results.filter((r) => r.statusCode === 204)).toHaveLength(5);
    expect(results.filter((r) => r.statusCode === 503)).toHaveLength(15);
    expect(c.sms.sent).toHaveLength(5);
    expect(await c.db.select().from(otpCodes)).toHaveLength(5);
    expect((await c.db.select().from(smsDaily).where(eq(smsDaily.day, '2026-12-14')))[0].count).toBe(5);
    expect(c.alerter.alerts).toHaveLength(1);
  });
});

describe('LoggingAdminAlerter', () => {
  test('posts { text } to the webhook', async () => {
    const bodies: string[] = [];
    const server = createServer((rq, rs) => {
      let b = '';
      rq.on('data', (d) => (b += d));
      rq.on('end', () => {
        bodies.push(b);
        rs.end();
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address() as { port: number };
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    await new LoggingAdminAlerter(`http://127.0.0.1:${port}/hook`).alert('cap reached');
    server.close();
    expect(JSON.parse(bodies[0])).toEqual({ text: 'cap reached' });
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  test('a failing webhook does not throw', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(new LoggingAdminAlerter('http://127.0.0.1:1/hook').alert('x')).resolves.toBeUndefined();
    err.mockRestore();
  });
});
