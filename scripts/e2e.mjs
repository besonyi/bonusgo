#!/usr/bin/env node
// Walks the stamping loop over HTTP against a real API and Postgres. Run with `pnpm e2e`.
// Starts its own API on a free port against a dedicated database (bonusgo_e2e, recreated
// each run) and stops it afterwards. Never touches bonusgo_dev or bonusgo_test.
import { spawn, spawnSync } from 'node:child_process';
import { randomInt, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiDir = path.join(root, 'apps/api');
const requireFromApi = createRequire(path.join(apiDir, 'package.json'));

const tsxCli = requireFromApi.resolve('tsx/cli');
const PG_BASE = process.env.E2E_POSTGRES_URL ?? 'postgres://bonusgo:bonusgo@127.0.0.1:5432';
const E2E_DB = 'bonusgo_e2e';
const COOLDOWN_SECONDS = 3;
const WEB_ORIGIN = 'http://localhost:5173';

const phone = () => `+373 69${String(randomInt(0, 1_000_000)).padStart(6, '0')}`.replace(' ', '');
const PHONES = { admin: phone(), owner: phone(), customer: phone(), staff: phone() };

let api; // child process
let apiOutput = '';
let baseUrl;
let stepNo = 0;

class Failure extends Error {}

function step(text) {
  stepNo += 1;
  console.log(`\n${stepNo}. ${text}`);
}
function ok(text) {
  console.log(`   ok  ${text}`);
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

async function prepareDatabase() {
  const { default: postgres } = await import(pathToFileURL(requireFromApi.resolve('postgres')).href);
  const sql = postgres(`${PG_BASE}/postgres`, { max: 1, onnotice: () => {} });
  try {
    await sql.unsafe(`drop database if exists ${E2E_DB} with (force)`);
    await sql.unsafe(`create database ${E2E_DB}`);
  } finally {
    await sql.end();
  }
  const url = `${PG_BASE}/${E2E_DB}`;
  const res = spawnSync(process.execPath, [tsxCli, 'src/db/migrate.ts'], {
    cwd: apiDir,
    env: { ...process.env, DATABASE_URL: url },
    encoding: 'utf8',
  });
  if (res.status !== 0) throw new Error(`migration failed:\n${res.stdout}${res.stderr}`);
  return url;
}

async function startApi(databaseUrl) {
  const port = await freePort();
  baseUrl = `http://127.0.0.1:${port}`;
  const env = {
    ...process.env,
    DATABASE_URL: databaseUrl,
    PORT: String(port),
    PLATFORM_ADMIN_PHONES: PHONES.admin,
    WEB_ORIGIN,
    STAMP_COOLDOWN_SECONDS: String(COOLDOWN_SECONDS),
    DEFAULT_COUNTRY: 'MD',
    SMS_ALLOWED_PREFIXES: '+373',
    TRUST_PROXY: 'false',
    ALERT_WEBHOOK_URL: '',
  };
  api = spawn(process.execPath, [tsxCli, 'src/server.ts'], {
    cwd: apiDir,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  api.stdout.on('data', (d) => (apiOutput += d));
  api.stderr.on('data', (d) => (apiOutput += d));
  api.on('exit', (code) => {
    if (!stopping) console.error(`API exited early with code ${code}\n${apiOutput}`);
  });
  for (let i = 0; i < 150; i++) {
    try {
      if ((await fetch(`${baseUrl}/health`)).ok) return;
    } catch {
      /* not up yet */
    }
    await sleep(200);
  }
  throw new Error(`API did not start:\n${apiOutput}`);
}

let stopping = false;
async function stopApi() {
  if (!api || api.exitCode !== null) return;
  stopping = true;
  const exited = new Promise((resolve) => api.once('exit', resolve));
  api.kill('SIGTERM');
  const timer = setTimeout(() => api.kill('SIGKILL'), 5000);
  await exited;
  clearTimeout(timer);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A client with its own device id; `web` keeps the session cookie, `app` a bearer token. */
function client(kind) {
  const c = { kind, deviceId: randomUUID(), token: null };
  c.call = async (method, url, body, extraHeaders = {}) => {
    const headers = { 'x-device-id': c.deviceId, ...extraHeaders };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (c.token) {
      if (kind === 'web') {
        headers.cookie = `bg_session=${c.token}`;
        headers.origin = WEB_ORIGIN;
      } else {
        headers.authorization = `Bearer ${c.token}`;
      }
    }
    const res = await fetch(baseUrl + url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = text;
    }
    c.last = { method, url, body, status: res.status, json, setCookie: res.headers.getSetCookie() };
    return c.last;
  };
  return c;
}

function fail(c, message) {
  const r = c.last;
  throw new Failure(
    `${message}\n   request:  ${r.method} ${r.url} ${r.body === undefined ? '' : JSON.stringify(r.body)}` +
      `\n   response: ${r.status} ${JSON.stringify(r.json)}`,
  );
}

/** Asserts on the client's most recent response. */
function expectStatus(c, status, text) {
  if (c.last.status !== status) fail(c, `${text}: expected status ${status}`);
  ok(text);
}
function expectError(c, status, code, text) {
  if (c.last.status !== status || c.last.json?.error !== code) fail(c, `${text}: expected ${status} ${code}`);
  ok(text);
}
function expectEqual(c, actual, expected, text) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    fail(c, `${text}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
  ok(text);
}

/** Waits for the code the API printed for this phone after `fromIndex`. */
async function readCode(phoneNumber, fromIndex) {
  for (let i = 0; i < 50; i++) {
    const m = new RegExp(`\\[sms\\] ${phoneNumber.replace('+', '\\+')}: BonusGo: (\\d{6})`).exec(apiOutput.slice(fromIndex));
    if (m) return m[1];
    await sleep(100);
  }
  throw new Failure(`no login code for ${phoneNumber} in the API output:\n${apiOutput}`);
}

async function login(c, phoneNumber) {
  const from = apiOutput.length;
  await c.call('POST', '/auth/request-code', { phone: phoneNumber });
  expectStatus(c, 204, `code requested for ${phoneNumber}`);
  const code = await readCode(phoneNumber, from);
  await c.call('POST', '/auth/verify', { phone: phoneNumber, code, client: c.kind });
  expectStatus(c, 200, `${c.kind} client logged in with the code from the API log`);
  c.token = c.last.json.token;
  if (c.kind === 'web') {
    if ('token' in c.last.json) fail(c, 'the web client should get no session token in the body');
    const cookie = c.last.setCookie.find((s) => s.startsWith('bg_session='));
    if (!cookie) fail(c, 'the web client should receive a session cookie');
    c.token = cookie.split(';')[0].slice('bg_session='.length);
    ok('session cookie set');
  }
}

async function walk() {
  const owner = client('web');
  const admin = client('web');
  const customer = client('app');
  const staff = client('app');

  step('Owner logs in on the web, signs up a business, sees it pending');
  await login(owner, PHONES.owner);
  await owner.call('POST', '/businesses', {
    name: 'Cafe E2E',
    category: 'coffee',
    city: 'chisinau',
    ownerName: 'Ion Owner',
    email: 'owner@example.com',
    address: 'Strada Test 1',
  });
  expectStatus(owner, 201, 'business created');
  const business = owner.last.json;
  expectEqual(owner, business.status, 'pending', 'business is pending');
  const businessId = business.id;

  step('Admin approves; owner sets the program (3 stamps, welcome bonus 1) and invites staff');
  await login(admin, PHONES.admin);
  await admin.call('POST', `/admin/businesses/${businessId}/approve`);
  expectStatus(admin, 200, 'admin approved the business');
  await owner.call('GET', `/businesses/${businessId}`);
  expectEqual(owner, owner.last.json.status, 'approved', 'owner sees approved');
  const locationId = owner.last.json.locations[0]?.id;
  if (!locationId) fail(owner, 'the business should have a location');
  await owner.call('PUT', `/businesses/${businessId}/program`, {
    stampName: 'cafea',
    stampsRequired: 4, // ruling 10: ready after 3 stamps
    rewardTextRo: 'O cafea gratis',
    rewardTextRu: 'Бесплатный кофе',
    welcomeBonus: 1,
  });
  expectStatus(owner, 200, 'program saved');
  await owner.call('POST', `/businesses/${businessId}/staff`, { phone: PHONES.staff });
  expectStatus(owner, 201, 'staff invited');

  step('Customer logs in on the app: has a QR and a member code, and no shop cards');
  await login(customer, PHONES.customer);
  await customer.call('GET', '/me');
  expectStatus(customer, 200, 'GET /me');
  const me = customer.last.json.user;
  if (!/^bg1:[A-Za-z0-9_-]{43}$/.test(me.qr)) fail(customer, 'the QR should be bg1: and a 43-character token');
  ok('QR has the bg1: format');
  await customer.call('GET', '/me/shop-cards');
  expectEqual(customer, customer.last.json, [], 'no cards yet');

  step('Staff logs in, sees the membership, looks up the customer by QR and stamps +1');
  await login(staff, PHONES.staff);
  await staff.call('GET', '/me');
  const membership = staff.last.json.memberships.find((m) => m.businessId === businessId);
  if (!membership) fail(staff, 'staff should have a membership of the business');
  expectEqual(staff, [membership.role, membership.businessStatus], ['staff', 'approved'], 'staff membership, approved business');
  const staffMe = staff.last.json.user;
  const stampUrl = `/businesses/${businessId}/stamps`;
  await staff.call('POST', `/businesses/${businessId}/lookup`, { qr: me.qr });
  expectStatus(staff, 200, 'lookup by QR');
  const customerId = staff.last.json.customer.id;
  expectEqual(staff, staff.last.json.progress.stamps, 0, 'customer starts at 0');
  const firstKey = randomUUID();
  const firstBody = { customerId, amount: 1, locationId, idempotencyKey: firstKey };
  await staff.call('POST', stampUrl, firstBody);
  expectStatus(staff, 200, 'stamp +1');
  const first = staff.last.json;
  expectEqual(staff, [first.progress.stamps, first.progress.target], [2, 4], 'staff sees 2/4 (1 stamp + welcome bonus)');
  await customer.call('GET', '/me/shop-cards');
  expectEqual(customer, customer.last.json[0]?.summary.stamps.progress, { stamps: 2, target: 4, readyRewards: 0 }, 'customer sees 2/4');

  step('Immediate second stamp is refused; a retry of the first one returns the same event');
  await staff.call('POST', stampUrl, { customerId, amount: 1, locationId, idempotencyKey: randomUUID() });
  expectError(staff, 429, 'cooldown', 'second stamp refused with cooldown');
  if (!(staff.last.json.retryAfterSeconds > 0)) fail(staff, 'cooldown should carry retryAfterSeconds');
  expectEqual(staff, staff.last.json.kind, 'stamps', 'the refusal names the stamps');
  await staff.call('POST', stampUrl, firstBody);
  expectStatus(staff, 200, 'retry with the same idempotency key accepted');
  expectEqual(staff, staff.last.json.eventId, first.eventId, 'same event returned');
  await customer.call('GET', '/me/shop-cards');
  expectEqual(customer, customer.last.json[0].summary.stamps.progress.stamps, 2, 'still 2 stamps, not 3');

  step(`Wait out the ${COOLDOWN_SECONDS} s cooldown, stamp +2, redeem, undo, redeem again`);
  await sleep((COOLDOWN_SECONDS + 1) * 1000);
  await staff.call('POST', stampUrl, { customerId, amount: 2, locationId, idempotencyKey: randomUUID() });
  expectStatus(staff, 200, 'stamp +2');
  expectEqual(staff, staff.last.json.progress, { stamps: 1, target: 4, readyRewards: 1 }, 'reward ready, 1/4');
  const redeemUrl = `/businesses/${businessId}/redemptions`;
  await staff.call('POST', redeemUrl, { customerId, locationId, idempotencyKey: randomUUID() });
  expectStatus(staff, 200, 'redeem');
  expectEqual(staff, staff.last.json.progress, { stamps: 1, target: 4, readyRewards: 0 }, 'reward used, 1/4');
  const redeemEvent = staff.last.json.eventId;
  await staff.call('POST', `/businesses/${businessId}/events/${redeemEvent}/undo`);
  expectStatus(staff, 200, 'undo the redemption');
  expectEqual(staff, staff.last.json.progress, { stamps: 1, target: 4, readyRewards: 1 }, 'reward ready again');
  await staff.call('POST', redeemUrl, { customerId, locationId, idempotencyKey: randomUUID() });
  expectStatus(staff, 200, 'redeem again');
  expectEqual(staff, staff.last.json.progress.readyRewards, 0, 'reward used again');

  step('A non-BonusGo QR and an unknown well-formed QR both give unknown_card');
  await staff.call('POST', `/businesses/${businessId}/lookup`, { qr: 'https://example.com/pay/123' });
  expectError(staff, 404, 'unknown_card', 'web link refused');
  const fakeToken = randomUUID().replaceAll('-', '') + randomUUID().replaceAll('-', '').slice(0, 11);
  await staff.call('POST', `/businesses/${businessId}/lookup`, { qr: `bg1:${fakeToken}` });
  expectError(staff, 404, 'unknown_card', 'well-formed unknown code refused');

  step('Customer regenerates the QR: the old code is unknown, the new one works');
  await customer.call('POST', '/me/qr/regenerate');
  expectStatus(customer, 200, 'QR regenerated');
  const newQr = customer.last.json.qr;
  if (newQr === me.qr) fail(customer, 'the new QR should differ');
  await staff.call('POST', `/businesses/${businessId}/lookup`, { qr: me.qr });
  expectError(staff, 404, 'unknown_card', 'old code refused');
  await staff.call('POST', `/businesses/${businessId}/lookup`, { qr: newQr });
  expectStatus(staff, 200, 'new code accepted');
  expectEqual(staff, staff.last.json.customer.id, customerId, 'same customer');

  step('Staff cannot stamp their own customer account');
  await staff.call('POST', `/businesses/${businessId}/lookup`, { qr: staffMe.qr });
  expectError(staff, 403, 'self_stamp_forbidden', 'lookup of own QR refused');
  await staff.call('POST', stampUrl, { customerId: staffMe.id, amount: 1, locationId, idempotencyKey: randomUUID() });
  expectError(staff, 403, 'self_stamp_forbidden', 'stamping own account refused');

  step('Owner turns on the discount (1 000 MDL, 3 %) and points (5 %)');
  await owner.call('GET', `/businesses/${businessId}/programs`);
  expectStatus(owner, 200, 'programmes read');
  const programs = owner.last.json;
  await owner.call('PUT', `/businesses/${businessId}/programs`, {
    ...programs,
    discount: { enabled: true, levels: [{ spendMinor: 100_000, percent: 3 }], validityMonths: null },
    points: { enabled: true, percent: 5 },
  });
  expectStatus(owner, 200, 'programmes saved');
  const [level] = owner.last.json.discount.levels;
  expectEqual(owner, [owner.last.json.discount.levels.length, level.spendMinor, level.percent], [1, 100_000, 3], 'one discount level: 1 000 MDL, 3 %');
  expectEqual(owner, owner.last.json.points, { enabled: true, percent: 5 }, 'points on at 5 %');
  expectEqual(owner, owner.last.json.stamps.stampsRequired, 4, 'the stamp programme is unchanged');

  step('Staff gives a stamp, then records a 1 200 MDL bill right after, with no wait: both are recorded');
  const visitUrl = `/businesses/${businessId}/visits`;
  await sleep((COOLDOWN_SECONDS + 1) * 1000);
  await staff.call('POST', visitUrl, { customerId, locationId, idempotencyKey: randomUUID(), stamps: 1 });
  expectStatus(staff, 200, 'stamp-only visit');
  expectEqual(staff, staff.last.json.summary.stamps.progress, { stamps: 2, target: 4, readyRewards: 0 }, 'stamp given, 2/4');
  expectEqual(
    staff,
    [staff.last.json.cooldownSecondsLeft > 0, staff.last.json.billCooldownSecondsLeft],
    [true, 0],
    'the stamps cool, the bill does not',
  );
  await staff.call('POST', visitUrl, { customerId, locationId, idempotencyKey: randomUUID(), stamps: 1, billMinor: 120_000 });
  expectError(staff, 429, 'cooldown', 'the bill with another stamp is refused');
  expectEqual(staff, staff.last.json.kind, 'stamps', 'the refusal names the stamps, nothing is dropped silently');
  await staff.call('POST', visitUrl, { customerId, locationId, idempotencyKey: randomUUID(), stamps: 0, billMinor: 120_000 });
  expectStatus(staff, 200, 'the bill with 0 stamps is recorded at once');
  expectEqual(staff, staff.last.json.billCooldownSecondsLeft > 0, true, 'now the bill cools too');

  step('The 1 200 MDL bill: no discount yet, 60 points earned');
  expectEqual(
    staff,
    staff.last.json.receipt,
    { billMinor: 120_000, discountPercent: 0, discountMinor: 0, pointsUsed: 0, payMinor: 120_000, pointsEarned: 60 },
    'receipt: pay 1 200 MDL, 60 points earned',
  );
  expectEqual(staff, [staff.last.json.summary.discount.percent, staff.last.json.summary.discount.spentMinor], [3, 120_000], '3 % reached after the first bill');
  expectEqual(staff, staff.last.json.summary.points.balance, 60, 'points balance 60');
  await customer.call('GET', '/me/shop-cards');
  expectEqual(
    customer,
    [customer.last.json[0].summary.discount.percent, customer.last.json[0].summary.discount.spentMinor, customer.last.json[0].summary.points.balance],
    [3, 120_000, 60],
    'shop card shows 3 %, spend 1 200 MDL and 60 points',
  );

  step('After the cooldown: a 450 MDL bill with 3 % off, paid partly with points');
  await sleep((COOLDOWN_SECONDS + 1) * 1000);
  await staff.call('POST', visitUrl, { customerId, locationId, idempotencyKey: randomUUID(), stamps: 0, billMinor: 45_000, pointsToUse: 61 });
  expectError(staff, 409, 'not_enough_points', 'more points than the balance refused');
  const secondKey = randomUUID();
  await staff.call('POST', visitUrl, { customerId, locationId, idempotencyKey: secondKey, stamps: 0, billMinor: 45_000, pointsToUse: 60 });
  expectStatus(staff, 200, 'visit with a bill and 60 points');
  const second = staff.last.json;
  expectEqual(
    staff,
    second.receipt,
    { billMinor: 45_000, discountPercent: 3, discountMinor: 1_350, pointsUsed: 60, payMinor: 37_650, pointsEarned: 18 },
    'receipt: 3 % off = 13,50 MDL, 60 points used, pay 376,50 MDL, 18 points earned',
  );
  expectEqual(staff, [second.summary.discount.spentMinor, second.summary.points.balance], [165_000, 18], 'spend 1 650 MDL, balance 18');
  await customer.call('GET', '/me/shop-cards');
  expectEqual(
    customer,
    [customer.last.json[0].summary.discount.percent, customer.last.json[0].summary.discount.spentMinor, customer.last.json[0].summary.points.balance],
    [3, 165_000, 18],
    'shop card shows 3 %, spend 1 650 MDL and 18 points',
  );

  step('Staff finds the customer by member code');
  await customer.call('GET', '/me');
  const memberCode = customer.last.json.user.memberCode;
  if (!/^\d{6}$/.test(memberCode)) fail(customer, 'the member code should be six digits');
  ok(`member code ${memberCode} has six digits`);
  await staff.call('POST', `/businesses/${businessId}/lookup`, { code: memberCode });
  expectStatus(staff, 200, 'lookup by member code');
  expectEqual(staff, staff.last.json.customer.id, customerId, 'same customer');
  expectEqual(staff, [staff.last.json.summary.discount.spentMinor, staff.last.json.summary.points.balance], [165_000, 18], 'wallet matches the shop card');

  step('Undo the last visit: spend and points go back to what they were');
  await staff.call('POST', `/businesses/${businessId}/events/${second.eventId}/undo`);
  expectStatus(staff, 200, 'undo the 450 MDL visit');
  expectEqual(staff, [staff.last.json.summary.discount.spentMinor, staff.last.json.summary.points.balance], [120_000, 60], 'spend 1 200 MDL, 60 points');
  await customer.call('GET', '/me/shop-cards');
  expectEqual(
    customer,
    [customer.last.json[0].summary.discount.spentMinor, customer.last.json[0].summary.points.balance],
    [120_000, 60],
    'shop card restored',
  );

  step('Customer regenerates the QR: the member code changes and the old one is unknown');
  await customer.call('POST', '/me/qr/regenerate');
  expectStatus(customer, 200, 'QR regenerated again');
  const newCode = customer.last.json.memberCode;
  if (!/^\d{6}$/.test(newCode) || newCode === memberCode) fail(customer, 'the member code should be new and six digits');
  ok(`member code is now ${newCode}`);
  await staff.call('POST', `/businesses/${businessId}/lookup`, { code: memberCode });
  expectError(staff, 404, 'unknown_card', 'old member code refused');
  await staff.call('POST', `/businesses/${businessId}/lookup`, { code: newCode });
  expectStatus(staff, 200, 'new member code accepted');

  step('Owner removes the staff member; their next stamp is forbidden');
  await owner.call('GET', `/businesses/${businessId}/staff`);
  const row = owner.last.json.find((s) => s.phone === PHONES.staff);
  if (!row) fail(owner, 'the staff list should contain the staff member');
  await owner.call('DELETE', `/businesses/${businessId}/staff/${row.id}`);
  expectStatus(owner, 204, 'staff removed');
  await staff.call('POST', stampUrl, { customerId, amount: 1, locationId, idempotencyKey: randomUUID() });
  expectError(staff, 403, 'forbidden', 'removed staff member refused');
}

let exitCode = 0;
try {
  console.log(`BonusGo end-to-end walk-through (database ${E2E_DB}, cooldown ${COOLDOWN_SECONDS} s)`);
  const url = await prepareDatabase();
  await startApi(url);
  console.log(`API running at ${baseUrl}`);
  await walk();
  console.log(`\nAll ${stepNo} steps passed.`);
} catch (err) {
  exitCode = 1;
  console.error(`\nFAILED at step ${stepNo}: ${err instanceof Failure ? err.message : (err.stack ?? err)}`);
} finally {
  await stopApi();
}
process.exit(exitCode);
