# BonusGo Stamping Loop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A customer logs in by phone, shows a QR code in the app, and a staff member scans it in the same app to stamp, redeem and undo, for a business that signed up on the web and was approved by the platform admin.

**Architecture:** One pnpm monorepo with a JSON HTTP API over Postgres, an Expo app for customers and staff, and a small web app for business owners and the platform admin. All stamp rules live in the API; the stamp arithmetic is a pure module so it can be tested without a database. Clients send and receive error *codes* and translate them themselves.

**Tech Stack:** TypeScript everywhere. API: Node, Fastify, zod, Drizzle ORM, Postgres, Vitest. App: React Native with Expo (latest stable SDK, Expo Router), TanStack Query, expo-camera, expo-secure-store, i18next, jest-expo. Web: Vite, React, React Router, TanStack Query, i18next. Phone parsing: libphonenumber-js.

**Spec:** `docs/superpowers/specs/2026-12-13-bonusgo-design.md` (this plan implements §11 step 1 only).

## Global Constraints

- Languages: Romanian (default) and Russian in the app and the web app. Every user-visible string comes from `ro.json` / `ru.json`; both files have identical keys.
- Phone numbers: stored as E.164. Parsed with libphonenumber-js using `DEFAULT_COUNTRY` (value `MD`). No +373 literal in code; the allow-list comes from `SMS_ALLOWED_PREFIXES` (value `+373`).
- SMS limits: 3 codes per phone in 10 minutes, 5 per phone in 24 hours, 10 per device in 24 hours, 30 per IP address in 1 hour. A code expires after 5 minutes and after 5 wrong attempts. Daily cap `SMS_DAILY_CAP` (default 500 messages per calendar day, Europe/Chisinau).
- Sessions last 180 days, extended on use.
- Stamp card: stamps needed 2–20, welcome bonus 0–2, at most 5 stamps per scan, one active stamp card per business.
- Cooldown: the same customer can't be stamped again at the same business for 120 seconds.
- Undo: staff can undo their own last action for 600 seconds.
- Every stamp, redemption and undo records the staff member, business, location and time.
- Staff can't stamp or redeem their own card at a business where they work.
- The QR content is `bg1:` followed by an opaque random token. Never a phone number or a sequential ID.
- A business can stamp only when its status is `approved`. Each business row has `plan = 'free'`.
- Stamping at the till is a scan and one tap for +1. No typing.
- Our own visual identity; do not copy UDS's look, name or branding.

## Design skills for the UI tasks (11–14)

The owner asked for these skills to be used on every screen. Invoke each one at the point named.

- `impeccable`: before building a screen, for its design; again at the end of each UI task for critique and accessibility.
- `mattpocock-skills:prototype`: when a screen's layout is undecided (My cards, the Scan customer panel), build variants and let the owner pick.
- `emil-design-eng`: after a screen works, for spacing, press states and interaction feel.
- `break-ui`: before a UI task is committed, with long business names, long Russian reward text, 20-stamp cards, empty lists and many ready rewards.
- `animate`: before adding any motion. In the Expo app use `animate-expo`, its React Native counterpart, for the implementation.

**Not in this plan** (later steps of spec §11): wallet passes, push notifications, Discover and business pages, customers list, stats, owner corrections after the undo window, managing several locations, account deletion, admin suspend, deployment and the production SMS provider.

## Review Focus

1. **The network drops after staff tap +1 and the app retries.** The customer gets exactly one stamping and staff see the normal result, not an error. (Test in Task 8.)
2. **Two staff scan the same customer at the same moment.** One stamping succeeds; the other gets the cooldown message. (Test in Task 8.)
3. **Staff scan something that is not a current BonusGo code**: a regenerated code, a web link, a payment QR. They see "unknown card" and the scanner keeps working. (Tests in Tasks 8 and 13.)
4. **A phone number typed in a local form** (`069 123 456`, `373 69123456`, `+37369123456`) reaches the same account, including when an owner invites staff. (Tests in Tasks 3 and 5.)
5. **A staff member is removed, or the business is suspended or still pending, while the app is open.** The next stamp is refused with a clear message and the Scan tab disappears on refresh. (Tests in Tasks 8 and 13.)

---

## File Structure

```
package.json, pnpm-workspace.yaml, tsconfig.base.json, docker-compose.yml, .env.example, README.md
packages/shared/src/
  constants.ts      categories, cities, locales, LIMITS, QR_PREFIX
  errors.ts         ErrorCode union
  qr.ts             formatQr, parseQr
  schemas.ts        zod request/response schemas and their inferred types
  index.ts
apps/api/src/
  config.ts         env parsing
  clock.ts          Clock interface, systemClock
  db/schema.ts      Drizzle tables
  db/client.ts      createDb
  app.ts            buildApp(deps) – registers plugins and routes
  server.ts         starts the app
  http/errors.ts    AppError, error handler
  http/auth.ts      requireUser, requireMember, requireAdmin
  auth/phone.ts     normalizePhone
  auth/sms.ts       SmsProvider, ConsoleSmsProvider, AdminAlerter
  auth/otp.ts       requestCode, verifyCode
  auth/sessions.ts  createSession, findSession, revokeSession
  auth/routes.ts
  me/routes.ts      /me, profile, QR regenerate, /me/cards
  businesses/service.ts, businesses/routes.ts   sign-up, program, staff
  admin/routes.ts
  stamping/engine.ts    pure stamp arithmetic
  stamping/service.ts   lookup, stamp, redeem, undo (transactions)
  stamping/routes.ts
apps/api/test/        helpers.ts plus one *.test.ts per module
apps/mobile/
  app/_layout.tsx, app/(auth)/phone.tsx, code.tsx, name.tsx
  app/(tabs)/_layout.tsx, index.tsx (My cards), scan.tsx, profile.tsx
  app/qr.tsx          full-screen QR
  src/api/client.ts, src/auth/session.tsx, src/i18n/{index.ts,ro.json,ru.json}
  src/staff/context.ts      chosen business and location
  src/staff/scanMachine.ts  reducer for the scan flow
apps/web/src/
  api.ts, i18n/{index.ts,ro.json,ru.json}, App.tsx
  routes/Login.tsx, BusinessSignup.tsx, Dashboard.tsx, Program.tsx, Staff.tsx, AdminBusinesses.tsx
```

---

### Task 1: Monorepo, shared package, local database

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `docker-compose.yml`, `.env.example`, `.gitignore`
- Create: `packages/shared/{package.json,tsconfig.json}`, `packages/shared/src/{constants,errors,qr,index}.ts`
- Test: `packages/shared/src/qr.test.ts`

**Interfaces:**
- Produces (package name `@bonusgo/shared`):
  - `CATEGORIES = ['coffee','barber','beauty','car_wash','other'] as const`, `CITIES = ['chisinau'] as const`, `LOCALES = ['ro','ru'] as const`
  - `LIMITS = { stampsRequiredMin: 2, stampsRequiredMax: 20, welcomeBonusMax: 2, maxStampsPerScan: 5, cooldownSeconds: 120, undoWindowSeconds: 600 }`
  - `QR_PREFIX = 'bg1:'`, `formatQr(token: string): string`, `parseQr(text: string): string | null` (returns the token, or `null` for anything that is not `bg1:` plus 43 base64url characters)
  - `type ErrorCode = 'invalid_phone' | 'country_not_allowed' | 'rate_limited' | 'sms_cap_reached' | 'code_invalid' | 'code_expired' | 'too_many_attempts' | 'unauthenticated' | 'forbidden' | 'not_found' | 'validation' | 'business_not_approved' | 'unknown_card' | 'cooldown' | 'self_stamp_forbidden' | 'no_reward_ready' | 'undo_not_allowed' | 'undo_conflict' | 'no_program'`
- Root scripts: `pnpm test` runs every workspace's tests, `pnpm db:up` starts Postgres 16 from `docker-compose.yml` with databases `bonusgo_dev` and `bonusgo_test` on port 5432.

- [ ] **Step 1: Write the failing test**

```ts
import { formatQr, parseQr } from './qr';
const token = 'A'.repeat(43);
test('round trip', () => expect(parseQr(formatQr(token))).toBe(token));
test.each(['', 'https://example.com', token, 'bg1:short', 'bg2:' + token, 'bg1:' + 'A'.repeat(42) + '!'])(
  'rejects %s', (text) => expect(parseQr(text)).toBeNull());
test('trims whitespace', () => expect(parseQr(' bg1:' + token + '\n')).toBe(token));
```

- [ ] **Step 2: Run `pnpm --filter @bonusgo/shared test`** — expected: FAIL, module `./qr` not found.
- [ ] **Step 3: Create the workspace files and implement `constants.ts`, `errors.ts`, `qr.ts`, `index.ts`** with the exact exports above.
- [ ] **Step 4: Run `pnpm --filter @bonusgo/shared test`** — expected: PASS. Run `pnpm db:up` — expected: `pg_isready` succeeds.
- [ ] **Step 5: Commit** — `git commit -m "Scaffold monorepo and shared package"`

---

### Task 2: API skeleton, database schema, test harness

**Files:**
- Create: `apps/api/{package.json,tsconfig.json,drizzle.config.ts,vitest.config.ts}`, `apps/api/src/{config,clock,app,server}.ts`, `apps/api/src/db/{schema,client}.ts`, `apps/api/src/http/errors.ts`, `apps/api/test/helpers.ts`
- Test: `apps/api/test/health.test.ts`

**Interfaces:**
- Produces:
  - `interface Clock { now(): Date }`, `systemClock`
  - `class AppError extends Error { constructor(status: number, code: ErrorCode, extra?: { retryAfterSeconds?: number }) }`. Every error response body is `{ error: ErrorCode, retryAfterSeconds?: number }`. zod failures map to 400 `validation`.
  - `buildApp(deps: { db: Db; clock: Clock; sms: SmsProvider; alerter: AdminAlerter; config: Config }): FastifyInstance`
  - `Config` fields: `databaseUrl`, `defaultCountry`, `smsAllowedPrefixes: string[]`, `smsDailyCap`, `platformAdminPhones: string[]`, `webOrigin`, `sessionDays` (180), `alertWebhookUrl?`
  - Test helpers: `createTestApp(): Promise<{ app, db, clock: FakeClock, sms: FakeSms }>` (truncates all tables), `FakeClock.advance(seconds)`, `FakeSms.sent: { phone, code }[]`, `loginAs(app, phone, firstName?): Promise<{ token, userId }>` (added in Task 4)
- Tables (all ids `uuid`, all times `timestamptz`):

| Table | Columns |
|---|---|
| `users` | `id`, `phone` unique, `first_name` null, `birthday` date null, `locale` default `'ro'`, `qr_token` unique, `status` (`active`,`suspended`), `created_at` |
| `otp_codes` | `id`, `phone`, `code_hash`, `device_id`, `ip`, `attempts` default 0, `expires_at`, `consumed_at` null, `created_at` |
| `sms_daily` | `day` date primary key, `count` int |
| `sessions` | `id`, `user_id`, `token_hash` unique, `device_id`, `expires_at`, `revoked_at` null, `created_at`, `last_used_at` |
| `businesses` | `id`, `name`, `category`, `city`, `owner_name`, `email`, `status` (`pending`,`approved`,`rejected`,`suspended`), `plan` default `'free'`, `created_at` |
| `locations` | `id`, `business_id`, `address`, `created_at` |
| `memberships` | `id`, `business_id`, `user_id` null, `invited_phone`, `role` (`owner`,`staff`), `accepted_at` null, `removed_at` null, `created_at`; unique (`business_id`,`invited_phone`) where `removed_at` is null |
| `stamp_programs` | `business_id` primary key, `stamp_name`, `stamps_required`, `reward_text_ro`, `reward_text_ru`, `welcome_bonus`, `updated_at` |
| `cards` | `id`, `user_id`, `business_id`, `stamps`, `target`, `status` (`active`,`ready`,`redeemed`), `created_at`, `redeemed_at` null; unique (`user_id`,`business_id`) where `status = 'active'` |
| `stamp_events` | `id`, `business_id`, `location_id`, `customer_id`, `staff_id`, `type` (`stamp`,`redeem`,`undo`), `amount` int, `bonus` int default 0, `deltas` jsonb, `idempotency_key`, `undoes_event_id` null, `undone_at` null, `created_at`; unique (`business_id`,`idempotency_key`) |

- [ ] **Step 1: Write the failing test**

```ts
test('GET /health', async () => {
  const { app } = await createTestApp();
  const res = await app.inject({ method: 'GET', url: '/health' });
  expect(res.statusCode).toBe(200);
  expect(res.json()).toEqual({ ok: true });
});
test('unknown route returns the error shape', async () => {
  const { app } = await createTestApp();
  const res = await app.inject({ method: 'GET', url: '/nope' });
  expect(res.statusCode).toBe(404);
  expect(res.json()).toEqual({ error: 'not_found' });
});
```

- [ ] **Step 2: Run `pnpm --filter api test`** — expected: FAIL, `createTestApp` not found.
- [ ] **Step 3: Implement the files above.** Generate the first migration with `drizzle-kit generate`; the Vitest global setup applies migrations to `bonusgo_test` once. Test files run serially (`fileParallelism: false`) because they share one database.
- [ ] **Step 4: Run `pnpm --filter api test`** — expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Add API skeleton and database schema"`

---

### Task 3: Phone numbers and requesting a login code

**Files:**
- Create: `apps/api/src/auth/{phone,sms,otp,routes}.ts`
- Test: `apps/api/test/phone.test.ts`, `apps/api/test/otp-request.test.ts`

**Interfaces:**
- Produces:
  - `normalizePhone(input: string, defaultCountry: string): string | null` (E.164, or `null` if not a valid number)
  - `interface SmsProvider { send(phone: string, text: string): Promise<void> }`, `ConsoleSmsProvider` (logs the text)
  - `interface AdminAlerter { alert(message: string): Promise<void> }`; the default logs at error level and, if `alertWebhookUrl` is set, POSTs `{ text }` to it
  - `POST /auth/request-code` body `{ phone: string }`, header `X-Device-Id` (required, uuid) → `204`. Errors: 400 `invalid_phone`, 403 `country_not_allowed`, 429 `rate_limited` with `retryAfterSeconds`, 503 `sms_cap_reached`
  - The code is 6 digits from `crypto.randomInt`, stored as a SHA-256 hash. The SMS text is `BonusGo: <code>`.

- [ ] **Step 1: Write the failing tests**

```ts
// phone.test.ts
test.each(['069 123 456', '373 69123456', '+37369123456', '0 (69) 123-456'])(
  '%s → +37369123456', (raw) => expect(normalizePhone(raw, 'MD')).toBe('+37369123456'));
test.each(['', 'abc', '12', '+373'])('%s → null', (raw) => expect(normalizePhone(raw, 'MD')).toBeNull());

// otp-request.test.ts  (req = helper posting /auth/request-code with a device id and ip)
test('sends one 6-digit code', async () => {
  expect((await req('069123456')).statusCode).toBe(204);
  expect(sms.sent).toHaveLength(1);
  expect(sms.sent[0]).toMatchObject({ phone: '+37369123456', code: expect.stringMatching(/^\d{6}$/) });
});
test('invalid phone', async () => expect((await req('abc')).json()).toEqual({ error: 'invalid_phone' }));
test('prefix not on the allow-list', async () => {
  const res = await req('+40721234567');
  expect(res.statusCode).toBe(403);
  expect(res.json()).toEqual({ error: 'country_not_allowed' });
  expect(sms.sent).toHaveLength(0);
});
test('4th code for one phone inside 10 minutes is refused', async () => {
  for (let i = 0; i < 3; i++) expect((await req('069123456', { device: uuid() })).statusCode).toBe(204);
  const res = await req('069123456', { device: uuid() });
  expect(res.statusCode).toBe(429);
  expect(res.json().retryAfterSeconds).toBeGreaterThan(0);
  clock.advance(601);
  expect((await req('069123456', { device: uuid() })).statusCode).toBe(204);
});
test('6th code for one phone inside 24 hours is refused', async () => { /* 5 sends spaced 11 min apart pass, 6th → 429 */ });
test('11th code from one device inside 24 hours is refused', async () => { /* 10 different phones pass, 11th → 429 */ });
test('31st code from one IP inside 1 hour is refused', async () => { /* 30 phones and devices pass, 31st → 429 */ });
test('daily cap refuses and alerts once', async () => {
  const t = await createTestApp({ smsDailyCap: 2 });
  await t.req('069111111'); await t.req('069222222');
  const res = await t.req('069333333');
  expect(res.statusCode).toBe(503);
  expect(res.json()).toEqual({ error: 'sms_cap_reached' });
  await t.req('069444444');
  expect(t.alerter.alerts).toHaveLength(1);
});
```

- [ ] **Step 2: Run `pnpm --filter api test phone otp-request`** — expected: FAIL, modules not found.
- [ ] **Step 3: Implement.** Checks run in this order: parse, allow-list, per-phone, per-device, per-IP, daily cap, then insert the code row, increment `sms_daily` for today in Europe/Chisinau, and send. The limits count `otp_codes` rows by `created_at` against `clock.now()`. `createTestApp` accepts config overrides and exposes `alerter.alerts`.
- [ ] **Step 4: Run the same command** — expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Add phone parsing and login code requests with SMS limits"`

---

### Task 4: Verifying the code, sessions, profile and QR token

**Files:**
- Create: `apps/api/src/auth/sessions.ts`, `apps/api/src/http/auth.ts`, `apps/api/src/me/routes.ts`; `packages/shared/src/schemas.ts`
- Modify: `apps/api/src/auth/{otp,routes}.ts`, `apps/api/test/helpers.ts` (add `loginAs`)
- Test: `apps/api/test/auth-verify.test.ts`, `apps/api/test/me.test.ts`

**Interfaces:**
- Produces:
  - `POST /auth/verify` body `{ phone, code, client: 'app' | 'web' }` → `{ token: string, isNewUser: boolean }`. For `client: 'web'` it also sets cookie `bg_session` (httpOnly, Secure, SameSite=Lax). Errors: 400 `code_invalid`, 400 `code_expired`, 429 `too_many_attempts`
  - `POST /auth/logout` → 204, revokes the session
  - `requireUser(request): Promise<User>` reads `Authorization: Bearer <token>` or the `bg_session` cookie; 401 `unauthenticated` otherwise, and for a suspended user. A cookie-authenticated request that is not GET must carry an `Origin` equal to `config.webOrigin`, else 403 `forbidden`.
  - `GET /me` → `MeResponse = { user: { id, phone, firstName: string | null, birthday: string | null, locale: 'ro' | 'ru', qr: string }, memberships: { businessId, businessName, businessStatus, role: 'owner' | 'staff', locations: { id, address }[] }[], isPlatformAdmin: boolean }` (`qr` is the full `bg1:…` text; memberships list accepted, non-removed ones)
  - `PATCH /me` body `{ firstName?: string (1–40 chars), birthday?: string | null (YYYY-MM-DD), locale?: 'ro' | 'ru' }` → `MeResponse`
  - `POST /me/qr/regenerate` → `{ qr: string }`
  - The session token and the QR token are each 32 random bytes as base64url (43 characters). The session token is stored as a SHA-256 hash; the QR token is stored as is.
  - First successful verify for a phone creates the user. On every verify, memberships with `invited_phone` equal to the phone and `user_id` null are linked and get `accepted_at`.

- [ ] **Step 1: Write the failing tests**

```ts
// auth-verify.test.ts
test('correct code creates a user and a session', async () => {
  await req('069123456');
  const res = await verify('069123456', sms.sent[0].code);
  expect(res.json()).toMatchObject({ token: expect.stringMatching(/^[\w-]{43}$/), isNewUser: true });
  const me = await get('/me', res.json().token);
  expect(me.json().user).toMatchObject({ phone: '+37369123456', firstName: null, locale: 'ro' });
  expect(parseQr(me.json().user.qr)).not.toBeNull();
});
test('second login is not a new user and a code works once', async () => { /* isNewUser false; reusing a code → code_invalid */ });
test('code expires after 5 minutes', async () => { /* clock.advance(301) → 400 code_expired */ });
test('5 wrong attempts lock the code', async () => {
  await req('069123456');
  for (let i = 0; i < 5; i++) expect((await verify('069123456', '000000')).json()).toEqual({ error: 'code_invalid' });
  expect((await verify('069123456', sms.sent[0].code)).json()).toEqual({ error: 'too_many_attempts' });
});
test('session lasts 180 days from last use', async () => { /* advance 179 days → 200; then 181 days idle → 401 */ });
test('logout revokes', async () => { /* /me → 401 unauthenticated */ });
test('web client gets a cookie; cookie POST without matching Origin is refused', async () => { /* 403 forbidden */ });

// me.test.ts
test('PATCH /me sets the name', async () => { /* firstName 'Ion' returned by GET /me */ });
test('empty name is rejected', async () => { /* 400 validation */ });
test('regenerating the QR invalidates the old one', async () => {
  const { token } = await loginAs(app, '069123456', 'Ion');
  const before = (await get('/me', token)).json().user.qr;
  const after = (await post('/me/qr/regenerate', token)).json().qr;
  expect(after).not.toBe(before);
  expect((await get('/me', token)).json().user.qr).toBe(after);
});
```

- [ ] **Step 2: Run `pnpm --filter api test auth-verify me`** — expected: FAIL.
- [ ] **Step 3: Implement.** `verifyCode` checks the newest unconsumed code for the phone. `loginAs` in the test helpers goes through request-code and verify, then sets the name.
- [ ] **Step 4: Run the same command** — expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Add code verification, sessions, profile and QR token"`

---

### Task 5: Business sign-up, staff and admin approval

**Files:**
- Create: `apps/api/src/businesses/{service,routes}.ts`, `apps/api/src/admin/routes.ts`
- Modify: `apps/api/src/http/auth.ts`, `packages/shared/src/schemas.ts`, `apps/api/test/helpers.ts`
- Test: `apps/api/test/businesses.test.ts`, `apps/api/test/admin.test.ts`

**Interfaces:**
- Produces:
  - `requireMember(request, businessId, roles: ('owner' | 'staff')[]): Promise<{ user: User; role: 'owner' | 'staff' }>`: 403 `forbidden` if the user has no accepted, non-removed membership with one of the roles
  - `requireAdmin(request): Promise<User>`: 403 `forbidden` unless the user's phone is in `config.platformAdminPhones`
  - `POST /businesses` body `{ name (2–80), category (one of CATEGORIES), city (one of CITIES), ownerName (1–80), email, address (3–200) }` → 201 `Business = { id, name, category, city, status: 'pending', plan: 'free' }`. Creates one location with the address and an accepted `owner` membership for the caller.
  - `GET /businesses/:id` (owner or staff) → `Business & { locations }`
  - `GET /businesses/:id/staff` (owner) → `{ id, phone, firstName: string | null, role, accepted: boolean }[]`
  - `POST /businesses/:id/staff` (owner) body `{ phone }` → 201. Normalizes the phone; 400 `invalid_phone`. If a user with that phone exists the membership is accepted at once. Inviting the same phone twice returns the existing membership.
  - `DELETE /businesses/:id/staff/:membershipId` (owner) → 204, sets `removed_at`. An owner membership can't be removed (403 `forbidden`).
  - `GET /admin/businesses?status=pending|approved|rejected|suspended` → `(Business & { ownerName, email, ownerPhone, createdAt })[]`
  - `POST /admin/businesses/:id/approve` and `/reject` → `Business`
  - Test helper `createApprovedBusiness(app, ownerPhone): Promise<{ businessId, locationId, ownerToken }>`

- [ ] **Step 1: Write the failing tests**

```ts
// businesses.test.ts
test('sign-up creates a pending business with the caller as owner', async () => {
  const { token } = await loginAs(app, '069000001', 'Ana');
  const res = await post('/businesses', token, { name: 'Cafeneaua X', category: 'coffee', city: 'chisinau', ownerName: 'Ana', email: 'a@example.com', address: 'Str. Test 1' });
  expect(res.statusCode).toBe(201);
  expect(res.json()).toMatchObject({ status: 'pending', plan: 'free' });
  expect((await get('/me', token)).json().memberships).toMatchObject([{ role: 'owner', businessStatus: 'pending', locations: [{ address: 'Str. Test 1' }] }]);
});
test('unknown category is rejected', async () => { /* 400 validation */ });
test('invite by local-format phone is accepted on first login', async () => {
  const { businessId, ownerToken } = await createApprovedBusiness(app, '069000001');
  expect((await post(`/businesses/${businessId}/staff`, ownerToken, { phone: '069 000 002' })).statusCode).toBe(201);
  const staff = await loginAs(app, '+37369000002', 'Vlad');
  expect((await get('/me', staff.token)).json().memberships).toMatchObject([{ businessId, role: 'staff' }]);
});
test('invite of an existing user is accepted at once', async () => { /* accepted: true in the staff list */ });
test('staff cannot invite, list or remove staff', async () => { /* 403 forbidden for each */ });
test('removed staff lose the membership', async () => { /* DELETE → GET /me memberships [] */ });
test('a non-member cannot read the business', async () => { /* 403 forbidden */ });

// admin.test.ts
test('only platform admins see pending businesses', async () => { /* other user → 403; admin → list of 1 */ });
test('approve changes the status seen by the owner', async () => { /* GET /me → businessStatus 'approved' */ });
test('reject sets rejected', async () => { /* status 'rejected' */ });
```

- [ ] **Step 2: Run `pnpm --filter api test businesses admin`** — expected: FAIL.
- [ ] **Step 3: Implement** the service, routes, guards and the `createApprovedBusiness` helper.
- [ ] **Step 4: Run the same command** — expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Add business sign-up, staff invites and admin approval"`

---

### Task 6: Stamp card setup

**Files:**
- Modify: `apps/api/src/businesses/{service,routes}.ts`, `packages/shared/src/schemas.ts`
- Test: `apps/api/test/program.test.ts`

**Interfaces:**
- Produces:
  - `Program = { stampName: string (1–30), stampsRequired: number (2–20), rewardTextRo: string (1–120), rewardTextRu: string (1–120), welcomeBonus: number (0–2) }`
  - `PUT /businesses/:id/program` (owner) body `Program` → `Program` (creates or replaces)
  - `GET /businesses/:id/program` (owner or staff) → `Program`, or 404 `no_program`
  - `getProgram(db, businessId): Promise<Program | null>` in `businesses/service.ts`

- [ ] **Step 1: Write the failing test**

```ts
const valid = { stampName: 'cafea', stampsRequired: 10, rewardTextRo: 'O cafea gratuită', rewardTextRu: 'Бесплатный кофе', welcomeBonus: 1 };
test('owner sets and reads the program', async () => { /* PUT 200, GET returns valid */ });
test('no program yet', async () => { /* GET → 404 no_program */ });
test.each([{ stampsRequired: 1 }, { stampsRequired: 21 }, { welcomeBonus: 3 }, { welcomeBonus: -1 }, { rewardTextRu: '' }, { stampsRequired: 2.5 }])(
  'rejects %o', async (patch) => expect((await put({ ...valid, ...patch })).json()).toEqual({ error: 'validation' }));
test('staff can read but not change it', async () => { /* GET 200, PUT 403 forbidden */ });
```

- [ ] **Step 2: Run `pnpm --filter api test program`** — expected: FAIL.
- [ ] **Step 3: Implement.** The zod schema takes its bounds from `LIMITS`.
- [ ] **Step 4: Run the same command** — expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Add stamp card setup"`

---

### Task 7: Stamp arithmetic (pure module)

**Files:**
- Create: `apps/api/src/stamping/engine.ts`
- Test: `apps/api/test/engine.test.ts`

**Interfaces:**
- Produces:

```ts
type CardStatus = 'active' | 'ready' | 'redeemed';
type CardState = { id: string; stamps: number; target: number; status: CardStatus; createdAt: Date };
type CardDelta = { cardId: string; created: boolean; target: number; stampsBefore: number; stampsAfter: number; statusBefore: CardStatus | null; statusAfter: CardStatus | null };   // null = the card does not exist
type Progress = { stamps: number; target: number; readyRewards: number };   // also exported from @bonusgo/shared

applyStamp(cards: CardState[], input: { amount: number; bonus: number; currentTarget: number; newId: () => string }): CardDelta[];
applyRedeem(cards: CardState[]): CardDelta[];          // oldest 'ready' card → 'redeemed'; throws NoRewardReady
invertDeltas(deltas: CardDelta[]): CardDelta[];        // reverse order, before/after swapped; a created card inverts to statusAfter null
applyDeltas(cards: CardState[], deltas: CardDelta[], now: Date): CardState[];
summarize(cards: CardState[], currentTarget: number): Progress;
```

- Rules:
  - Stamps (`amount + bonus`) go onto the `active` card. With no active card, a new one is created with `target = currentTarget`.
  - A card that reaches its target becomes `ready`. Leftover stamps go onto a new card with `currentTarget`, repeating until none are left.
  - An existing active card keeps its own target, whatever `currentTarget` is.
  - `summarize` reports the active card's `stamps` and `target` (or `0` and `currentTarget` with none) and the number of `ready` cards.

- [ ] **Step 1: Write the failing test**

```ts
const card = (over: Partial<CardState>): CardState => ({ id: 'c1', stamps: 0, target: 10, status: 'active', createdAt: new Date(0), ...over });
const run = (cards: CardState[], amount: number, bonus = 0, currentTarget = 10) => {
  let n = 0; const deltas = applyStamp(cards, { amount, bonus, currentTarget, newId: () => `n${++n}` });
  return { deltas, after: applyDeltas(cards, deltas, new Date(1)) };
};
test('first stamp creates a card', () => expect(summarize(run([], 1).after, 10)).toEqual({ stamps: 1, target: 10, readyRewards: 0 }));
test('welcome bonus is added', () => expect(summarize(run([], 1, 2).after, 10)).toEqual({ stamps: 3, target: 10, readyRewards: 0 }));
test('reaching the target makes the card ready', () =>
  expect(summarize(run([card({ stamps: 9 })], 1).after, 10)).toEqual({ stamps: 0, target: 10, readyRewards: 1 }));
test('extra stamps carry over', () =>
  expect(summarize(run([card({ stamps: 8 })], 5).after, 10)).toEqual({ stamps: 3, target: 10, readyRewards: 1 }));
test('one scan can fill several small cards', () =>
  expect(summarize(run([card({ stamps: 1, target: 2 })], 5, 0, 2).after, 2)).toEqual({ stamps: 0, target: 2, readyRewards: 3 }));
test('a card in progress keeps its old target', () =>
  expect(summarize(run([card({ stamps: 6, target: 10 })], 1, 0, 5).after, 5)).toEqual({ stamps: 7, target: 10, readyRewards: 0 }));
test('the carry-over card uses the new target', () =>
  expect(summarize(run([card({ stamps: 9, target: 10 })], 3, 0, 5).after, 5)).toEqual({ stamps: 2, target: 5, readyRewards: 1 }));
test('redeem takes the oldest ready card', () => { /* two ready cards → the earlier createdAt becomes 'redeemed', readyRewards 1 */ });
test('redeem with nothing ready throws', () => expect(() => applyRedeem([card({ stamps: 3 })])).toThrow(NoRewardReady));
test('inverting restores the original', () => {
  const before = [card({ stamps: 8 })]; const { deltas, after } = run(before, 5);
  expect(applyDeltas(after, invertDeltas(deltas), new Date(2))).toEqual(before);   // created cards are removed
});
```

- [ ] **Step 2: Run `pnpm --filter api test engine`** — expected: FAIL.
- [ ] **Step 3: Implement `engine.ts`** with the signatures and rules above. `applyDeltas` adds a card for a delta with `statusBefore` null, removes it for `statusAfter` null, and sets `redeemedAt`-style timestamps from `now` only in the service, not here.
- [ ] **Step 4: Run the same command** — expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Add stamp arithmetic"`

---

### Task 8: Looking up a customer and stamping

**Files:**
- Create: `apps/api/src/stamping/{service,routes}.ts`
- Modify: `packages/shared/src/schemas.ts`
- Test: `apps/api/test/stamping.test.ts`

**Interfaces:**
- Consumes: `requireMember`, `getProgram`, the engine functions, `parseQr`, `normalizePhone`.
- Produces:
  - `POST /businesses/:id/lookup` (owner or staff) body `{ qr: string }` or `{ phone: string }` → `Lookup = { customer: { id: string, firstName: string | null }, progress: Progress, cooldownSecondsLeft: number }`. Errors: 404 `unknown_card` (unparseable QR, unknown token, unknown or invalid phone, suspended customer), 403 `self_stamp_forbidden`
  - `POST /businesses/:id/stamps` (owner or staff) body `{ customerId, amount: 1–5, locationId, idempotencyKey: uuid }` → `ActionResult = { eventId: string, progress: Progress, undoUntil: string (ISO time) }`. Errors: 429 `cooldown` with `retryAfterSeconds`, 403 `self_stamp_forbidden`, 404 `unknown_card`, 404 `no_program`
  - Every route in this task and Task 9 first checks the business: 403 `business_not_approved` unless its status is `approved`.
  - `locationId` must belong to the business, else 400 `validation`.
- Rules:
  - The whole stamping runs in one transaction that first takes `pg_advisory_xact_lock` on a hash of (`customerId`, `businessId`).
  - Cooldown: refused if this customer has a `stamp` event at this business with `undone_at` null created less than 120 seconds ago.
  - `bonus` is the program's `welcomeBonus` if the customer has no cards at this business at all, else 0.
  - A repeat of the same `idempotencyKey` returns the first call's `eventId` with current progress and writes nothing. This check comes before the cooldown check.
  - The event row stores `amount`, `bonus` and the engine's `deltas`.

- [ ] **Step 1: Write the failing tests**

```ts
// setup(): approved business with program { stampsRequired: 10, welcomeBonus: 1 }, a staff user, a customer 'Ion'
test('lookup by QR shows name and progress', async () =>
  expect((await lookup({ qr: customer.qr })).json()).toEqual({ customer: { id: customer.id, firstName: 'Ion' }, progress: { stamps: 0, target: 10, readyRewards: 0 }, cooldownSecondsLeft: 0 }));
test('lookup by phone in local format', async () => { /* { phone: '069 555 555' } → same customer */ });
test.each([{ qr: 'https://example.com' }, { qr: 'bg1:' + 'A'.repeat(43) }, { phone: '069999999' }, { phone: 'abc' }])(
  'lookup %o → unknown_card', async (body) => {
    const res = await lookup(body); expect(res.statusCode).toBe(404); expect(res.json()).toEqual({ error: 'unknown_card' });
  });
test('a regenerated QR makes the old one unknown', async () => { /* old → 404 unknown_card, new → 200 */ });
test('first stamp adds the welcome bonus and records who, where, when', async () => {
  const res = await stamp({ amount: 1 });
  expect(res.json().progress).toEqual({ stamps: 2, target: 10, readyRewards: 0 });
  expect(await events()).toMatchObject([{ type: 'stamp', amount: 1, bonus: 1, staff_id: staff.id, location_id: locationId, customer_id: customer.id }]);
});
test('second stamp inside 120 s is refused, then allowed', async () => {
  await stamp({ amount: 1 });
  const res = await stamp({ amount: 1 });
  expect(res.statusCode).toBe(429); expect(res.json()).toMatchObject({ error: 'cooldown' });
  expect(res.json().retryAfterSeconds).toBeLessThanOrEqual(120);
  clock.advance(121);
  expect((await stamp({ amount: 1 })).json().progress.stamps).toBe(3);   // no bonus the second time
});
test('lookup reports the cooldown', async () => { /* after a stamp: cooldownSecondsLeft between 1 and 120 */ });
test.each([0, 6, 1.5, -1])('amount %s is rejected', async (amount) => expect((await stamp({ amount })).json()).toEqual({ error: 'validation' }));
test('retry with the same idempotency key stamps once', async () => {
  const key = uuid(); const a = await stamp({ amount: 1, idempotencyKey: key }); const b = await stamp({ amount: 1, idempotencyKey: key });
  expect(b.statusCode).toBe(200); expect(b.json().eventId).toBe(a.json().eventId);
  expect(await events()).toHaveLength(1);
});
test('two staff stamping at the same moment: one succeeds, one gets cooldown', async () => {
  const results = await Promise.all([stamp({ amount: 1 }, staff), stamp({ amount: 1 }, staff2)]);
  expect(results.map((r) => r.statusCode).sort()).toEqual([200, 429]);
  expect(await events()).toHaveLength(1);
});
test('staff cannot stamp their own card', async () => { /* lookup and stamp → 403 self_stamp_forbidden */ });
test.each(['pending', 'rejected', 'suspended'])('business %s cannot stamp', async (status) => { /* 403 business_not_approved */ });
test('removed staff are refused', async () => { /* DELETE membership, then stamp → 403 forbidden */ });
test('no program set', async () => { /* 404 no_program */ });
test('a location of another business is rejected', async () => { /* 400 validation */ });
test('a card in progress keeps its target after the owner changes the program', async () => { /* 6/10, program → 5, stamp → 7/10 */ });
```

- [ ] **Step 2: Run `pnpm --filter api test stamping`** — expected: FAIL.
- [ ] **Step 3: Implement** `lookupCustomer`, `stampCustomer` in `service.ts` and the two routes. `undoUntil` is the event time plus 600 seconds.
- [ ] **Step 4: Run the same command** — expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Add customer lookup and stamping"`

---

### Task 9: Redeeming and undo

**Files:**
- Modify: `apps/api/src/stamping/{service,routes}.ts`
- Test: `apps/api/test/redeem-undo.test.ts`

**Interfaces:**
- Produces:
  - `POST /businesses/:id/redemptions` (owner or staff) body `{ customerId, locationId, idempotencyKey }` → `ActionResult`. Errors: 409 `no_reward_ready`, 403 `self_stamp_forbidden`. The cooldown does not apply to redeeming.
  - `POST /businesses/:id/events/:eventId/undo` (owner or staff) → `{ progress: Progress }`. Errors: 403 `undo_not_allowed`, 409 `undo_conflict`
- Undo rules:
  - Allowed only for the caller's own most recent `stamp` or `redeem` event at this business, not already undone, created at most 600 seconds ago. Anything else is `undo_not_allowed`.
  - If the customer has a later non-undone event at this business, the undo is refused with `undo_conflict`.
  - An undo applies `invertDeltas`, sets `undone_at` on the original, and writes an `undo` event with `undoes_event_id`, the staff member, location and time.
  - An undone stamp no longer counts for the cooldown.

- [ ] **Step 1: Write the failing tests**

```ts
// setup as Task 8 but program { stampsRequired: 3, welcomeBonus: 0 }; fill(n) stamps n with the clock advanced between
test('redeem a ready reward', async () => {
  await fill(3);
  const res = await redeem();
  expect(res.json().progress).toEqual({ stamps: 0, target: 3, readyRewards: 0 });
  expect(await events()).toContainEqual(expect.objectContaining({ type: 'redeem', staff_id: staff.id }));
});
test('redeem right after the filling stamp is not blocked by the cooldown', async () => { /* stamp 3 then redeem → 200 */ });
test('nothing to redeem', async () => { const res = await redeem(); expect(res.statusCode).toBe(409); expect(res.json()).toEqual({ error: 'no_reward_ready' }); });
test('redeem retry with the same key redeems once', async () => { /* two ready rewards, same key twice → readyRewards 1 */ });
test('staff cannot redeem their own reward', async () => { /* 403 self_stamp_forbidden */ });
test('undo a stamp, including carry-over cards', async () => {
  await fill(2); clock.advance(121);
  const s = await stamp({ amount: 5 });                       // 2+5 = 7 → two ready, 1/3
  expect(s.json().progress).toEqual({ stamps: 1, target: 3, readyRewards: 2 });
  expect((await undo(s.json().eventId)).json().progress).toEqual({ stamps: 2, target: 3, readyRewards: 0 });
});
test('after undo the customer can be stamped at once', async () => { /* stamp, undo, stamp → 200 */ });
test('undo a redemption gives the reward back', async () => { /* readyRewards 1 again */ });
test('undo after 600 s is refused', async () => { /* clock.advance(601) → 403 undo_not_allowed */ });
test('only the staff member who did it can undo', async () => { /* staff2, and the owner too → 403 undo_not_allowed */ });
test('only the last action can be undone, and only once', async () => { /* older event → 403; second undo → 403 */ });
test('undo is refused when the customer has a later event', async () => {
  const a = await stamp({ amount: 1 }, staff); clock.advance(121); await stamp({ amount: 1 }, staff2);
  const res = await undo(a.json().eventId, staff);
  expect(res.statusCode).toBe(409); expect(res.json()).toEqual({ error: 'undo_conflict' });
});
```

- [ ] **Step 2: Run `pnpm --filter api test redeem-undo`** — expected: FAIL.
- [ ] **Step 3: Implement** `redeemReward` and `undoEvent` in `service.ts`, using the same advisory lock as stamping, and the two routes.
- [ ] **Step 4: Run `pnpm --filter api test`** — expected: PASS for the whole API suite.
- [ ] **Step 5: Commit** — `git commit -m "Add redeeming and undo"`

---

### Task 10: The customer's cards

**Files:**
- Modify: `apps/api/src/me/routes.ts`, `packages/shared/src/schemas.ts`
- Test: `apps/api/test/my-cards.test.ts`

**Interfaces:**
- Produces: `GET /me/cards` → `MyCard[]` where `MyCard = { businessId, businessName, category, stampName, rewardTextRo, rewardTextRu, progress: Progress, lastStampAt: string }`. One entry per business where the customer has any card, including businesses where every card is redeemed (shown as `0/target`). Entries with `readyRewards > 0` come first, then by `lastStampAt` descending. Businesses that are not `approved` are left out.

- [ ] **Step 1: Write the failing test**

```ts
test('empty for a new customer', async () => expect((await get('/me/cards', token)).json()).toEqual([]));
test('lists progress per business, ready rewards first', async () => {
  // business A: 1/10 stamped last; business B (target 2): filled earlier
  const cards = (await get('/me/cards', token)).json();
  expect(cards.map((c) => c.businessName)).toEqual(['B', 'A']);
  expect(cards[0]).toMatchObject({ progress: { stamps: 0, target: 2, readyRewards: 1 }, rewardTextRo: expect.any(String), rewardTextRu: expect.any(String) });
});
test('a suspended business is hidden', async () => { /* set status suspended → [] */ });
test("another customer's cards are not returned", async () => { /* second customer sees [] */ });
```

- [ ] **Step 2: Run `pnpm --filter api test my-cards`** — expected: FAIL.
- [ ] **Step 3: Implement** the route, reusing `summarize`.
- [ ] **Step 4: Run the same command** — expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Add the customer's cards endpoint"`

---

### Task 11: App scaffold, languages and login

**Files:**
- Create: `apps/mobile` with `create-expo-app` (default TypeScript template, Expo Router), then `app/_layout.tsx`, `app/(auth)/{_layout,phone,code,name}.tsx`, `src/api/client.ts`, `src/auth/session.tsx`, `src/i18n/{index.ts,ro.json,ru.json}`
- Test: `apps/mobile/src/i18n/keys.test.ts`, `apps/mobile/src/api/client.test.ts`, `apps/mobile/app/(auth)/__tests__/login.test.tsx`

**Interfaces:**
- Consumes: the API routes of Tasks 3 and 4, types from `@bonusgo/shared`.
- Produces:
  - `api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T>` throws `ApiError { code: ErrorCode; retryAfterSeconds?: number }`. It sends `Authorization` from the stored token and `X-Device-Id` (a uuid created once and kept in expo-secure-store). A network failure throws `ApiError` with code `'network'` (a client-only code). The base URL comes from `EXPO_PUBLIC_API_URL`.
  - `SessionProvider`, `useSession(): { status: 'loading' | 'signedOut' | 'needsName' | 'signedIn'; me: MeResponse | null; signIn(token): Promise<void>; signOut(): Promise<void>; refresh(): Promise<void> }`. The token lives in expo-secure-store. A 401 from any call signs the user out.
  - `setLanguage(locale: 'ro' | 'ru')` changes i18next, stores the choice, and calls `PATCH /me` when signed in. The first-launch default is `ru` if the device language is Russian, else `ro`.
  - `errorMessage(code): string` returns the translation at `errors.<code>`, falling back to `errors.generic`.
- Screens:
  - `phone`: a RO | RU switch at the top, a phone field, a continue button. Shows the translated error under the field. For `rate_limited` it shows the wait in seconds.
  - `code`: six-digit field that submits when the sixth digit is entered, and a "send again" link that becomes active after 30 seconds.
  - `name`: first name (required) and optional birthday; shown only when `me.user.firstName` is null.

- [ ] **Step 1: Write the failing tests**

```ts
// keys.test.ts
test('ro and ru have the same keys', () => expect(flatKeys(ru)).toEqual(flatKeys(ro)));
test('every ErrorCode has a message in both languages', () => { /* errors.<code> exists for each code and for network, generic */ });

// client.test.ts (fetch mocked)
test('maps an error body to ApiError', async () => { /* 429 { error:'cooldown', retryAfterSeconds: 90 } → code 'cooldown', 90 */ });
test('a failed fetch becomes code network', async () => { /* fetch rejects → ApiError code 'network' */ });
test('sends the token and a stable device id', async () => { /* same X-Device-Id on two calls */ });

// login.test.tsx (api mocked)
test('phone → code → name → signed in', async () => { /* types 069123456, code 123456, name Ion; expect PATCH /me { firstName: 'Ion' } and status 'signedIn' */ });
test('shows the translated error for a wrong code', async () => { /* code_invalid → ro text from errors.code_invalid */ });
test('switching to RU changes the labels', async () => { /* continue button shows the ru string */ });
```

- [ ] **Step 2: Run `pnpm --filter mobile test`** — expected: FAIL.
- [ ] **Step 3: Implement.** Add `"@bonusgo/shared": "workspace:*"` and set Metro's `watchFolders` to the repo root so the shared package resolves.
- [ ] **Step 4: Run `pnpm --filter mobile test`** — expected: PASS. Run `pnpm --filter mobile exec tsc --noEmit` — expected: no errors.
- [ ] **Step 5: Commit** — `git commit -m "Add the app scaffold, languages and login"`

---

### Task 12: My cards, the QR code and Profile

**Files:**
- Create: `apps/mobile/app/(tabs)/{_layout,index,profile}.tsx`, `apps/mobile/app/qr.tsx`, `apps/mobile/src/cards/{CardRow.tsx,useMyCards.ts}`
- Modify: `src/i18n/{ro,ru}.json`
- Test: `apps/mobile/app/(tabs)/__tests__/cards.test.tsx`

**Interfaces:**
- Consumes: `useSession`, `api`, `GET /me/cards`, `POST /me/qr/regenerate`.
- Produces: tabs **My cards** and **Profile**; Task 13 adds **Scan** between them.
- Screens:
  - **My cards:** the customer's QR at the top (react-native-qrcode-svg, value `me.user.qr`) with the first name and a button that opens `qr.tsx`. Below, one `CardRow` per `MyCard`: business name, a row of `target` dots with `stamps` filled, `stamps/target`, and the reward text in the current language. A row with `readyRewards > 0` is highlighted and labelled with `cards.rewardReady` (plus the count when above 1). Pull to refresh, and refetch when the tab gains focus. Empty state text `cards.empty`.
  - **qr.tsx:** the QR full screen on a white background at maximum screen brightness (expo-brightness, restored on close), and the first name.
  - **Profile:** name, phone, the RO | RU switch, "new QR code" (confirm dialog, then `POST /me/qr/regenerate` and `refresh()`), log out.

- [ ] **Step 1: Write the failing test**

```tsx
test('shows the QR and the cards, ready first', async () => {
  mockApi({ '/me/cards': [ready('Barber Y', 5), inProgress('Cafeneaua X', 6, 10)] });
  render(<MyCards />);
  expect(await screen.findByText('Barber Y')).toBeTruthy();
  expect(screen.getByText('6/10')).toBeTruthy();
  expect(screen.getByText(ro.cards.rewardReady)).toBeTruthy();
  expect(screen.getByTestId('my-qr').props.value).toBe(me.user.qr);
});
test('reward text follows the language', async () => { /* ru selected → rewardTextRu shown */ });
test('empty state', async () => { /* [] → ro.cards.empty */ });
test('regenerating asks first and then shows the new code', async () => { /* confirm → POST called → qr value changes */ });
```

- [ ] **Step 2: Run `pnpm --filter mobile test cards`** — expected: FAIL.
- [ ] **Step 3: Implement** the screens above.
- [ ] **Step 4: Run `pnpm --filter mobile test`** — expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Add My cards, the QR code and Profile"`

---

### Task 13: Staff mode — the Scan tab

**Files:**
- Create: `apps/mobile/app/(tabs)/scan.tsx`, `apps/mobile/src/staff/{context.ts,scanMachine.ts,CustomerPanel.tsx,PhoneLookup.tsx}`
- Modify: `apps/mobile/app/(tabs)/_layout.tsx`, `src/i18n/{ro,ru}.json`, `app.json` (camera permission text in both languages)
- Test: `apps/mobile/src/staff/scanMachine.test.ts`, `apps/mobile/src/staff/context.test.ts`, `apps/mobile/app/(tabs)/__tests__/scan.test.tsx`

**Interfaces:**
- Consumes: `useSession`, `api`, `parseQr`, the routes of Tasks 8 and 9, `LIMITS`.
- Produces:
  - `staffBusinesses(me: MeResponse)`: memberships whose `businessStatus` is `'approved'`. The Scan tab is shown only when this list is not empty.
  - `useStaffContext(): { business, location, choose(businessId, locationId): void, needsChoice: boolean }`. The choice is stored on the device. With exactly one business and one location it is chosen automatically. A stored choice that is no longer in `staffBusinesses(me)` is dropped.
  - `scanReducer(state: ScanState, event: ScanEvent): ScanState` with

```ts
type ScanState =
  | { step: 'scanning'; notice?: ErrorCode | 'network' }
  | { step: 'lookingUp' }
  | { step: 'customer'; lookup: Lookup; picked: number | null; error?: ErrorCode | 'network' }
  | { step: 'submitting'; lookup: Lookup; action: 'stamp' | 'redeem' | 'undo'; idempotencyKey: string }
  | { step: 'done'; lookup: Lookup; last: { kind: 'stamp' | 'redeem'; eventId: string; undoUntil: string } | null; progress: Progress };
type ScanEvent =
  | { type: 'scanned'; text: string } | { type: 'lookupOk'; lookup: Lookup } | { type: 'lookupFailed'; code: ErrorCode | 'network' }
  | { type: 'pick'; amount: number } | { type: 'submit'; action: 'stamp' | 'redeem' | 'undo'; idempotencyKey: string }
  | { type: 'actionOk'; result: ActionResult | { progress: Progress }; kind: 'stamp' | 'redeem' | 'undo' }
  | { type: 'actionFailed'; code: ErrorCode | 'network' } | { type: 'next' };
```

- Behaviour:
  - **Scanning:** `CameraView` with `barcodeScannerSettings={{ barcodeTypes: ['qr'] }}`. A scanned text that `parseQr` rejects never calls the API: the state stays `scanning` with notice `unknown_card`. `scanned` events are ignored outside the `scanning` step. A "find by phone" link opens `PhoneLookup`. If camera permission is denied, the screen explains how to enable it and still offers phone lookup.
  - **Customer:** first name, progress dots, ready rewards. A large **+1** button stamps at once. Smaller **+2 … +5** chips set `picked` and reveal a **Confirm** button. If `readyRewards > 0`, a **Redeem** button is shown. If `cooldownSecondsLeft > 0`, the stamp buttons are disabled with a countdown; Redeem stays enabled.
  - **Submitting:** the app creates one `idempotencyKey` per tap. On `network` failure the state returns to `customer` with the error and a **Try again** button that resends the *same* key.
  - **Done:** the new progress, a success haptic (expo-haptics), **Redeem** if a reward is ready, **Undo** while `undoUntil` is in the future, and **Scan next**, which also fires by itself after 8 seconds.
  - Errors `forbidden` and `business_not_approved` call `session.refresh()`, which removes the tab when the membership is gone, and show the translated message.

- [ ] **Step 1: Write the failing tests**

```ts
// scanMachine.test.ts
test('a non-BonusGo QR stays on scanning with a notice', () =>
  expect(scanReducer({ step: 'scanning' }, { type: 'scanned', text: 'https://example.com' })).toEqual({ step: 'scanning', notice: 'unknown_card' }));
test('a valid QR starts a lookup', () => expect(scanReducer({ step: 'scanning' }, { type: 'scanned', text: validQr }).step).toBe('lookingUp'));
test('scans are ignored while a customer is shown', () => { /* state unchanged */ });
test('lookup failure returns to scanning with the code', () => { /* notice 'unknown_card' */ });
test('network failure keeps the customer and the same key for retry', () => { /* submitting(key k) + actionFailed network → customer with error 'network' */ });
test('stamp ok → done with undo info', () => { /* last.kind 'stamp', progress from result */ });
test('undo ok → done with last null', () => { /* no Undo offered twice */ });
test('next → scanning', () => { /* from done and from customer */ });

// context.test.ts
test('pending businesses give no Scan tab', () => expect(staffBusinesses(meWith(['pending']))).toEqual([]));
test('one business and one location is chosen automatically', () => { /* needsChoice false */ });
test('two businesses need a choice, which is remembered', () => { /* needsChoice true → choose → false after remount */ });
test('a stored choice for a removed membership is dropped', () => { /* needsChoice true or no tab */ });

// scan.test.tsx (camera and api mocked)
test('scan then +1 sends one stamp request', async () => {
  fireScan(validQr); fireEvent.press(await screen.findByText('+1'));
  expect(apiCalls('/stamps')).toHaveLength(1);
  expect(apiCalls('/stamps')[0].body).toMatchObject({ amount: 1, customerId: 'u1', locationId: 'l1' });
  expect(await screen.findByText('3/10')).toBeTruthy();
});
test('+3 needs Confirm', async () => { /* press +3 → no call; press Confirm → amount 3 */ });
test('Try again after a network error reuses the idempotency key', async () => { /* two calls, equal keys */ });
test('cooldown disables stamping but not Redeem', async () => { /* +1 disabled, Redeem enabled */ });
test('forbidden refreshes the session', async () => { /* refresh called once */ });
```

- [ ] **Step 2: Run `pnpm --filter mobile test staff scan`** — expected: FAIL.
- [ ] **Step 3: Implement** the reducer, the context hook, the screen and its two components.
- [ ] **Step 4: Run `pnpm --filter mobile test`** and `pnpm --filter mobile exec tsc --noEmit` — expected: PASS, no errors.
- [ ] **Step 5: Commit** — `git commit -m "Add staff mode with scan, stamp, redeem and undo"`

---

### Task 14: Web app — business sign-up, stamp card, staff, admin approval

**Files:**
- Create: `apps/web` with the Vite React TypeScript template, then `src/{api.ts,App.tsx}`, `src/i18n/{index.ts,ro.json,ru.json}`, `src/routes/{Login,BusinessSignup,Dashboard,Program,Staff,AdminBusinesses}.tsx`
- Modify: `apps/api/src/app.ts` (CORS for `config.webOrigin` with credentials)
- Test: `apps/web/src/i18n/keys.test.ts`, `apps/web/src/routes/__tests__/{signup,program,admin}.test.tsx`, `apps/api/test/cors.test.ts`

**Interfaces:**
- Consumes: the routes of Tasks 3–6, called with `credentials: 'include'` and `client: 'web'` at verify, so the session is the `bg_session` cookie.
- Routes:
  - `/login`: phone, then code; same error handling as the app. A RO | RU switch in the page header on every route.
  - `/`: with no membership → `BusinessSignup`. Otherwise `Dashboard` for the first owner membership: a status banner (`pending`: waiting for approval; `rejected`; `approved`), then links to Program and Staff. A user who is only staff sees a note telling them to use the app.
  - `/signup` (`BusinessSignup`): name, category (select from `CATEGORIES`), city (select from `CITIES`), owner name, email, address.
  - `/program`: the five `Program` fields, number inputs bounded by `LIMITS`, with a live preview line ("10 × cafea → O cafea gratuită").
  - `/staff`: list with accepted or invited state, invite by phone, remove.
  - `/admin`: shown only when `me.isPlatformAdmin`; pending businesses with owner name, phone, email, and Approve / Reject buttons.
- Layout is single-column and usable at 360 px width.

- [ ] **Step 1: Write the failing tests**

```ts
// cors.test.ts (API)
test('preflight from the web origin is allowed with credentials', async () => { /* access-control-allow-origin = webOrigin, allow-credentials true */ });
test('another origin is not allowed', async () => { /* no access-control-allow-origin header */ });

// keys.test.ts — same two tests as the app's keys.test.ts, for the web files

// signup.test.tsx
test('submits the form and shows the pending banner', async () => { /* POST /businesses body has category 'coffee', city 'chisinau'; then ro pending text */ });
test('shows field errors for validation', async () => { /* 400 validation → ro errors.validation */ });
// program.test.tsx
test('loads, edits and saves the program', async () => { /* PUT body stampsRequired 8 */ });
test('inputs are bounded 2–20 and 0–2', async () => { /* min/max attributes */ });
// admin.test.tsx
test('approve removes the row', async () => { /* POST /admin/businesses/b1/approve called; row gone */ });
test('non-admin sees no admin page', async () => { /* redirected to / */ });
```

- [ ] **Step 2: Run `pnpm --filter web test` and `pnpm --filter api test cors`** — expected: FAIL.
- [ ] **Step 3: Implement** the web app and the CORS registration.
- [ ] **Step 4: Run `pnpm test`** (all workspaces) and `pnpm --filter web build` — expected: PASS, build succeeds.
- [ ] **Step 5: Commit** — `git commit -m "Add the web app for business owners and the platform admin"`

---

### Task 15: Run it end to end

**Files:**
- Create: `README.md`
- Modify: `.env.example`, root `package.json` (script `dev` starting the API on 3000 and the web app on 5173)

- [ ] **Step 1: Write `README.md`**: prerequisites, `pnpm install`, `pnpm db:up`, `pnpm --filter api db:migrate`, `pnpm dev`, `pnpm --filter mobile start`, the environment variables from `.env.example` with one line each, and how to read a login code from the API log in development.
- [ ] **Step 2: Run the whole loop by hand** with `PLATFORM_ADMIN_PHONES` set to your number, the app on two phones (or one phone and one simulator) pointed at the API over the local network:
  1. Web: log in, sign up a business, see "pending".
  2. Web `/admin`: approve it. Set the program to 3 stamps, welcome bonus 1. Invite the second phone's number as staff.
  3. Phone A (customer): log in, see the QR and an empty list.
  4. Phone B (staff): log in, see the Scan tab, scan phone A, tap +1. Expected: 2/3 on both phones after refresh.
  5. Phone B: scan again at once. Expected: countdown, +1 disabled.
  6. After 2 minutes: +2. Expected: reward ready, 1/3. Redeem, then Undo, then Redeem again.
  7. Phone B: scan any non-BonusGo QR. Expected: "unknown card", scanner still live.
  8. Phone A: Profile → new QR code. Phone B scanning a screenshot of the old code gets "unknown card".
  9. Switch both phones to Russian and check no Romanian text remains on the screens used above.
- [ ] **Step 3: Time step 4** from opening the Scan tab to the confirmed stamp. Expected: under 5 seconds on a mid-range Android phone. Record the result in the commit message; if it is slower, note where the time goes.
- [ ] **Step 4: Run `pnpm test`** — expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Add README and verify the stamping loop end to end"`

---

## Open before the pilot (not tasks in this plan)

- **SMS provider:** this plan ships `ConsoleSmsProvider` only. A real provider that delivers to Moldovan numbers must be chosen and added behind `SmsProvider` before step 3 of the spec's build order.
- **Hosting:** an EU cloud host with backups for the API and database, and test builds through TestFlight and Play internal testing.
