# Reward Sandbox Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a business run stamps, a discount card with levels and points (one of each, its own numbers), record purchases with a typed bill amount, show the customer one shop card per business, and give every customer a six-digit member code as a QR fallback.

**Architecture:** Money is integer bani everywhere. A pure rewards engine in the API works out each visit (discount, points used and earned, new spend) and returns a wallet delta that is stored on the event, exactly as the stamp engine stores card deltas, so undo stays a guarded inverse. A new `POST /businesses/:id/visits` records stamps and a purchase in one confirmation; `/stamps` stays for stamps-only callers. New API shapes are added beside the old ones, consumers switch, and the old shape is removed last, so every task leaves `pnpm test` and `pnpm typecheck` green.

**Tech Stack:** pnpm monorepo; `packages/shared` (zod 4), `apps/api` (Fastify 5, Drizzle, Postgres 16, Vitest), `apps/mobile` (Expo SDK 58, Expo Router, TanStack Query, i18next, jest-expo + RNTL), `apps/web` (Vite, React, React Router, Vitest + RTL), `scripts/e2e.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-13-bonusgo-design.md` — §5 (wording), §6.1, §6.2 (member code), §6.3 (programmes, flow, anti-abuse), §6.4 (dashboard), §11 step 2; round design `docs/superpowers/specs/2026-12-15-step2-build-design.md`. Mock-ups: `docs/mockups/level2/<Name>.png`, exported from the design canvas "BonusGo fancy look prototype" (Romanian page); a mock-up named `L2-X` below is the file `X.png`.

**Scope:** the reward sandbox and the member code. New and changed screens use the Level 2 look from the mock-ups through the existing theme tokens; Task 11 brings the remaining existing app screens to the same look. Not in this plan: the live stamp moment and full-screen celebration, Discover, wallet passes, stats and the customers list.

## Global Constraints

- Romanian, Russian and English for every new string, in `ro.json`, `ru.json` and `en.json` of the app it belongs to; the keys tests must keep passing. English is added as a locale in Task 0.
- Wording (spec §5): customer-facing text says *recompensă / bonus* (*награда / бонус*); *ștampilă / штамп* only where it names the stamp programme.
- Money is an integer number of bani (`…Minor`), MDL only. One point = 100 bani = 1 leu. Never a float in storage or in the API.
- Display money with `formatMdl` (Task 1) only: `"1 000 MDL"`, `"436,50 MDL"` (comma decimals, no-break space thousands, decimals only when not whole).
- Phone numbers are never hard-coded to +373 beyond the existing config.
- Colours only through theme tokens (`apps/mobile/src/theme/tokens.ts`, web CSS custom properties); ink colours come from `INK_COLORS` (Task 1).
- Staff speed (spec §4): giving a stamp stays a scan and one tap; a bill amount is one number and one tap.
- Every staff action is idempotent by `idempotencyKey`, serialised by `lockCustomer`, logged in `stamp_events` with staff, business, location and time.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Implementers never push.

## Rulings (builder's calls from spec §6.3, applied here)

1. An earned discount applies automatically; the level reached by a purchase applies from the next purchase.
2. Spend counts the bill before discount. It is added only while the discount programme is on.
3. `discountMinor = Math.round(billMinor * percent / 100)`.
4. Points used: whole points, at most the balance and at most `floor((bill − discount) / 100)`. Points earned: `floor(payMinor * percent / 10000)` where `payMinor = bill − discount − pointsUsed × 100`; earned only while the points programme is on. Spending points works whenever the balance is above zero.
5. Discount validity: with `validityMonths` set, the discount is active until `addMonthsClamped(lastPurchaseAt, validityMonths)` (UTC; Jan 31 + 1 month = Feb 28/29), exclusive. A purchase after that moment first resets spend to 0, gets no discount, then counts its own bill.
6. A switched-off programme keeps its row (`enabled = false`); earned rewards, discount and points stay usable.
7. Limits: 1–5 discount levels, spend thresholds strictly increasing and ≥ 100 bani, percent 1–50 strictly increasing; points 1–20 %; `validityMonths` null or 1–36; `maxBillMinor` 1 000–10 000 000, default 1 000 000.
8. Member codes exclude one repeated digit, `123456`, `234567`, …, `012345` and the descending runs; unique among all users; up to 10 random tries then 500.
9. When `validityMonths` changes, existing customers' end dates follow the new value (derived at read time).

10. Stamp rule *(owner decided 2026-12-15)*: the Nth visit is the reward. `stampsRequired` keeps its name and range (2–20) and means N; a card is **ready after N − 1 stamps** (change `applyStamp` in `stamping/engine.ts` and `summarize`; `progress.target` stays N for display, the last slot being the reward). Cards already in progress are migrated so nothing a customer earned is lost: a card whose `stamps ≥ target − 1` becomes `ready`.
11. Stamps per visit or per item *(owner decided)*: `stamp_programs.stamp_per` `'visit' | 'item'`, default `'visit'`; in `stampsProgramSchema` as `stampPer`. With `'visit'` the staff stepper starts at 1 and is a correction; with `'item'` staff set 1–5.

### Pre-flight rulings (2026-12-15, before Task 1; they bind the tasks named)

12. Limits are in bani as `LIMITS` states: `maxBillMinor` 100 000–10 000 000 bani (1 000–100 000 MDL), default 1 000 000 (10 000 MDL). Ruling 7's "1 000" means 1 000 MDL. (Tasks 1, 2, 10)
13. `formatMdl(minor, locale: Locale)` takes `'ro' | 'ru' | 'en'` and formats all three the same way (`1 000 MDL`, `436,50 MDL`): the amount is Moldovan money and reads the same on every screen. (Task 1)
14. Wherever a schema carries `rewardTextRo` and `rewardTextRu`, it also carries `rewardTextEn: string | null` (customer summary, reward history, programmes); screens pick the text with `rewardText(program, locale)` from Task 0. (Tasks 1, 4, 6, 7, 9, 10)
15. New category labels and every new string get English too, per Global Constraints (Task 1 step 4 lists only RO/RU). (All tasks)
16. Ruling 11's `stampPer`: Task 1 adds `stampPer: 'visit' | 'item'` (default `'visit'`) to `stampsProgramSchema`; Task 2 adds the `stamp_programs.stamp_per` column in its migration; Task 10's stamps block offers it as two radio options ("la fiecare vizită" / "la fiecare produs"). (Tasks 1, 2, 4, 8, 10)
17. Ruling 10 (ready after N − 1 stamps) is done in Task 4, with the `applyStamp`/`summarize` change and its own migration that marks in-progress cards with `stamps ≥ target − 1` as `ready`, plus a test for that migration's rule. (Task 4)

## Review Focus

- A bill typed as `450`, `450,5`, `450,50`, `0450` or `450,505` on the staff keypad: the first four are 45000/45050/45050/45000 bani, the last cannot be typed (third decimal refused); a bill over `maxBillMinor` is refused before sending with the ceiling shown. → Task 8 tests.
- Undoing a purchase after a later purchase for the same customer: refused with `undo_conflict`, nothing changes; undoing the latest one restores spend, points and `lastPurchaseAt` exactly. → Task 4 tests.
- Points: asking to use more than the balance or more than the amount left after discount gives `not_enough_points` (balance) or is capped (amount); two simultaneous visits cannot spend the same points twice. → Tasks 3, 4 tests.
- Owner lowers levels or switches the discount off while a customer holds 5 %: the customer's percent is recomputed from spend; with the programme off it still applies and spend stops growing. → Tasks 2, 3 tests.
- Expiry boundary: last purchase `2026-01-31T12:00Z` with 1 month validity is still active at `2026-02-28T11:59:59Z` and ended at `2026-02-28T12:00Z` (ruling 5). → Task 3 tests.

---

### Task 0: English as a third language

**Files:**
- Modify: `packages/shared/src/constants.ts` (`LOCALES = ['ro', 'ru', 'en']`), `apps/api/src/auth/*` (SMS code text per locale), `apps/api/src/db/schema.ts` (`stamp_programs.reward_text_en text null`), `packages/shared/src/schemas.ts` (`programSchema.rewardTextEn: string max 80 | null`, optional on input), `apps/mobile/src/i18n/index.ts` and `apps/web/src/i18n/index.ts` (register `en`, device languages other than ro/ru/en fall back to `ro`), the language pickers (mobile Profile, web header, first-launch picker)
- Create: `apps/mobile/src/i18n/en.json`, `apps/web/src/i18n/en.json` (every key present in `ro.json`), a drizzle migration
- Test: extend the existing i18n key-parity tests (or create `i18n.test.ts` in each app) so `en.json` must have exactly the keys of `ro.json`; an API test that a user with `locale: 'en'` gets the English SMS text; a test that a card with an empty `rewardTextEn` shows the Romanian text in English

**Interfaces:**
- Produces: `Locale = 'ro' | 'ru' | 'en'`; `rewardText(program, locale)` helper in shared (en → rewardTextEn ?? rewardTextRo; ru → rewardTextRu; ro → rewardTextRo), used everywhere a reward text is shown.

- [ ] **Step 1:** Write the failing parity and SMS tests. **Step 2:** run them, see them fail. **Step 3:** implement; English copy follows the wording rule (rewards and bonuses; "stamp" only for the stamp programme). **Step 4:** `pnpm test && pnpm typecheck` pass. **Step 5: Commit** `Add English as a third language`.

---

### Task 1: Shared vocabulary — constants, schemas, money and member-code helpers

**Files:**
- Modify: `packages/shared/src/constants.ts`, `packages/shared/src/schemas.ts`, `packages/shared/src/errors.ts` (if codes listed there), `packages/shared/src/index.ts`
- Create: `packages/shared/src/money.ts`, `packages/shared/src/memberCode.ts`
- Test: `packages/shared/src/money.test.ts`, `packages/shared/src/memberCode.test.ts`, `packages/shared/src/schemas.test.ts` (extend or create)

**Interfaces:**
- Produces (constants): `CATEGORIES = ['coffee','restaurant','barber','beauty','car_wash','shop','fitness','health','other']`; `INK_COLORS = ['#7A4A2B','#2F4BA8','#B03A6E','#0E7490','#5B6B1F','#6D3FA0','#B4471F','#16181D'] as const`, `type InkColor`; `CATEGORY_INK: Record<Category, InkColor>` = coffee `#7A4A2B`, restaurant `#B4471F`, barber `#2F4BA8`, beauty `#B03A6E`, car_wash `#0E7490`, shop `#5B6B1F`, fitness `#6D3FA0`, health `#0E7490`, other `#16181D`; `LIMITS` gains `discountLevelsMax: 5, discountPercentMin: 1, discountPercentMax: 50, pointsPercentMin: 1, pointsPercentMax: 20, validityMonthsMax: 36, maxBillMinorMin: 100_000, maxBillMinorMax: 10_000_000, maxBillMinorDefault: 1_000_000, minorPerPoint: 100`. `ERROR_CODES` gains `'program_off'`, `'bill_too_high'`, `'not_enough_points'`.
- Produces (money): `formatMdl(minor: number, locale: 'ro'|'ru'): string`; `parseBillInput(text: string): number | null` (digits with at most one `,` or `.` and at most 2 decimals → bani; `''`, `'0'`, more decimals, other characters → null).
- Produces (member code): `formatMemberCode(code: string): string` (`'482177'` → `'482-177'`); `parseMemberCode(text: string): string | null` (accepts `482177`, `482-177`, `482 177`, surrounding spaces; returns 6 digits); `isEasyMemberCode(code: string): boolean` per ruling 8.
- Produces (schemas, all exported with inferred types):
  - `stampsProgramSchema = programSchema.extend({ enabled: z.boolean() })`
  - `discountLevelSchema = { spendMinor: int ≥ 100, percent: int 1–50 }`; `discountProgramSchema = { enabled, levels: array 1–5 (refine: strictly increasing spendMinor and percent), validityMonths: int 1–36 | null }`
  - `pointsProgramSchema = { enabled, percent: int 1–20 }`
  - `programsSchema = { stamps: stampsProgramSchema | null, discount: discountProgramSchema | null, points: pointsProgramSchema | null, maxBillMinor: int within limits, inkColor: enum INK_COLORS | null }` (used for GET response and PUT body)
  - `customerSummarySchema = { stamps: { enabled, progress: progressSchema, stampName, rewardTextRo, rewardTextRu } | null, discount: { enabled, percent: int ≥0, spentMinor: int ≥0, levels: discountLevelSchema[], nextLevel: discountLevelSchema | null, endsAt: iso string | null } | null, points: { enabled, balance: int ≥0, percent } | null }`
  - `lookupBody` gains a third strict branch `{ code: string max 16 }`; `lookupResponse.customer` gains `phoneTail: string` (last 3 digits); `lookupResponse.progress` becomes `progressSchema.nullable()`; `lookupResponse` gains `summary: customerSummarySchema`.
  - `visitBody = { customerId: uuid, locationId: uuid, idempotencyKey: uuid, stamps: int 0–maxStampsPerScan, billMinor: int ≥ 1 optional, pointsToUse: int ≥ 0 optional }` refined: `stamps > 0 || billMinor !== undefined`; `pointsToUse` only with `billMinor`.
  - `receiptSchema = { billMinor, discountPercent, discountMinor, pointsUsed, payMinor, pointsEarned }` (ints ≥ 0)
  - `visitResult = { eventId, undoUntil: string, summary: customerSummarySchema, receipt: receiptSchema | null, rewardEarned: boolean }`
  - `shopCardSchema = { businessId, businessName, category, inkColor: enum INK_COLORS, summary: customerSummarySchema, lastActivityAt: string }`
  - `rewardHistoryItem = { businessId, businessName, rewardTextRo, rewardTextRu, redeemedAt: string }`
  - `meResponse.user` gains `memberCode: string`; `qrRegenerateResponse` gains `memberCode: string`.

- [ ] **Step 1: Write failing tests**

```ts
// money.test.ts
expect(formatMdl(100_000, 'ro')).toBe('1 000 MDL');
expect(formatMdl(43_650, 'ru')).toBe('436,50 MDL');
expect(formatMdl(0, 'ro')).toBe('0 MDL');
expect(parseBillInput('450')).toBe(45_000);
expect(parseBillInput('450,5')).toBe(45_050);
expect(parseBillInput('450.50')).toBe(45_050);
expect(parseBillInput('0450')).toBe(45_000);
expect(parseBillInput('450,505')).toBeNull();
expect(parseBillInput('')).toBeNull();
expect(parseBillInput('0')).toBeNull();
expect(parseBillInput('4a0')).toBeNull();
// memberCode.test.ts
expect(formatMemberCode('482177')).toBe('482-177');
expect(parseMemberCode(' 482-177 ')).toBe('482177');
expect(parseMemberCode('482 177')).toBe('482177');
expect(parseMemberCode('48217')).toBeNull();
for (const c of ['000000', '777777', '123456', '012345', '654321', '987654']) expect(isEasyMemberCode(c)).toBe(true);
expect(isEasyMemberCode('482177')).toBe(false);
// schemas.test.ts
expect(discountProgramSchema.safeParse({ enabled: true, levels: [{ spendMinor: 500_000, percent: 5 }, { spendMinor: 100_000, percent: 3 }], validityMonths: null }).success).toBe(false);
expect(discountProgramSchema.safeParse({ enabled: true, levels: [{ spendMinor: 100_000, percent: 3 }, { spendMinor: 500_000, percent: 3 }], validityMonths: 12 }).success).toBe(false);
expect(visitBody.safeParse({ customerId, locationId, idempotencyKey, stamps: 0 }).success).toBe(false);
expect(visitBody.safeParse({ customerId, locationId, idempotencyKey, stamps: 1, pointsToUse: 5 }).success).toBe(false);
expect(lookupBody.safeParse({ code: '482-177' }).success).toBe(true);
```

- [ ] **Step 2: Run** `pnpm --filter @bonusgo/shared test` — expect failures (missing exports).
- [ ] **Step 3: Implement** the constants, helpers and schemas above. `formatMdl` puts a no-break space (U+00A0) between digit groups and a plain space before `MDL`.
- [ ] **Step 4: Fix consumers so the repo still typechecks:** `apps/api` lookup returns `phoneTail`, `summary` and (nullable) `progress` — fill `summary` with only `stamps` for now from the existing programme, `discount: null, points: null`; `apps/mobile` treats `lookup.progress === null` as "no stamp section" wherever it reads it; `/me` and QR regenerate return `memberCode: ''` until Task 5 (typed, tested in Task 5). New categories get RO/RU labels in `apps/web` sign-up (`Restaurante/Рестораны`, `Magazine/Магазины`, `Fitness/Фитнес`, `Sănătate/Здоровье`).
- [ ] **Step 5: Run** `pnpm test && pnpm typecheck` — all pass.
- [ ] **Step 6: Commit** `Add the shared vocabulary for reward programmes and member codes`.

---

### Task 2: Programmes in the database and the programmes API

**Files:**
- Modify: `apps/api/src/db/schema.ts`, `apps/api/src/businesses/service.ts`, `apps/api/src/businesses/routes.ts`
- Create: `apps/api/drizzle/0002_*.sql` (generated with drizzle-kit, as earlier migrations were), `apps/api/src/programs/service.ts`
- Test: `apps/api/test/programs.test.ts`

**Interfaces:**
- Consumes: `programsSchema`, `INK_COLORS`, `LIMITS` (Task 1).
- Produces (schema): `stamp_programs.enabled boolean not null default true`; table `discount_programs (business_id uuid pk → businesses, enabled bool, levels jsonb not null, validity_months int null, updated_at)`; table `points_programs (business_id pk, enabled bool, percent int, updated_at)`; `businesses.ink_color text null`, `businesses.max_bill_minor integer not null default 1000000`; table `reward_wallets (user_id, business_id, spent_minor bigint {mode:'number'} not null default 0, points integer not null default 0, last_purchase_at timestamptz null, primary key (user_id, business_id))`; `stamp_events` gains `type` value `'visit'`, columns `bill_minor int null`, `discount_minor int not null default 0`, `points_used int not null default 0`, `points_earned int not null default 0`, `wallet_delta jsonb null`; `users.member_code text unique null`. Add the new tables to `allTables` in dependency order.
- Produces (service): `getPrograms(db: Executor, businessId: string): Promise<Programs>` (absent rows → null parts; `maxBillMinor` and `inkColor` from `businesses`); `setPrograms(deps, businessId, body: Programs): Promise<Programs>` (one transaction; a part sent as null leaves an existing row switched off, never deletes it); `resolveInk(category: string, inkColor: string | null): InkColor`.
- Produces (routes): `GET /businesses/:id/programs` (owner, staff), `PUT /businesses/:id/programs` (owner). Existing `GET/PUT /program` keep working and read/write the stamps part (`PUT /program` sets `enabled: true`).

- [ ] **Step 1: Write failing tests** in `programs.test.ts` (use `createTestApp` and helpers as the other API tests do):
  - `owner saves all three programmes and reads them back unchanged` (levels `[{100000,3},{500000,5},{1000000,10}]`, validity 12, points 5, maxBill 1 000 000, ink `#7A4A2B`).
  - `staff can read programmes but not save them` → PUT 403 `forbidden`.
  - `sending discount: null switches an existing discount programme off and keeps its levels` → GET returns `enabled: false`, same levels.
  - `levels out of order are refused` → 400 `validation`.
  - `old PUT /program still sets the stamps part` → GET /programs `stamps.enabled === true`.
  - `an ink colour outside the set is refused` → 400.
- [ ] **Step 2: Run** `pnpm --filter api test programs` — fail.
- [ ] **Step 3: Implement** schema, migration, service and routes.
- [ ] **Step 4: Run** `pnpm --filter api test && pnpm typecheck` — pass (existing stamping tests unchanged).
- [ ] **Step 5: Commit** `Store discount and points programmes beside stamps`.

---

### Task 3: The rewards engine (pure)

**Files:**
- Create: `apps/api/src/rewards/engine.ts`
- Test: `apps/api/test/rewards-engine.test.ts`

**Interfaces:**
- Produces:
  - `type Wallet = { spentMinor: number; points: number; lastPurchaseAt: Date | null }` (a missing wallet is `{0, 0, null}`)
  - `type WalletDelta = { created: boolean; before: SerialWallet; after: SerialWallet }`, `SerialWallet = { spentMinor; points; lastPurchaseAt: string | null }`
  - `addMonthsClamped(date: Date, months: number): Date`
  - `discountState(wallet: Wallet, program: DiscountProgram | null, now: Date): { percent: number; active: boolean; endsAt: Date | null; nextLevel: DiscountLevel | null }`
  - `computePurchase(input: { wallet: Wallet; walletExists: boolean; discount: DiscountProgram | null; points: PointsProgram | null; billMinor: number; pointsToUse: number; now: Date }): { receipt: Receipt; delta: WalletDelta }` — throws `NotEnoughPoints` when `pointsToUse > wallet.points`; caps `pointsToUse` at `floor((bill − discount)/100)` silently.
  - `invertWalletDelta(d: WalletDelta): WalletDelta`; `applyWalletDelta(current: Wallet | null, d: WalletDelta): Wallet | null` — throws `EngineError` (from `stamping/engine.ts`) when `current` does not equal `d.before` (or exists when `d.created` is about to be inverted to deletion and differs).
  - `summarizeDiscount(...)`/`summarizePoints(...)` helpers returning the `customerSummarySchema` parts (used by Tasks 4 and 6).
- Rules: rulings 1–6 and 9.

- [ ] **Step 1: Write failing tests** (each a named `it`, exact values):
  - `no discount before the first level`: spent 0, bill 45 000, levels 1 000/3 … → discount 0, spent after 45 000.
  - `the level reached applies from the next purchase`: spent 90 000, bill 20 000 → discount 0, spent 110 000; next purchase bill 45 000 → percent 3, discountMinor 1 350, payMinor 43 650.
  - `spend counts the bill before discount`.
  - `programme off: discount still applies, spend does not grow`.
  - `lowering the levels recomputes the percent from spend` (spent 300 000; levels changed to 2 000/3, 3 000/7 → percent 7).
  - `points earned on what is paid, rounded down`: bill 24 000, points 5 % → 12 points; bill 1 999 → 0 points.
  - `points used come off before earning`: balance 84, bill 45 000, use 84 → pay 36 600, earned 18 (5 %).
  - `points used are capped at the amount left`: balance 900, bill 45 000 with 3 % → max 436 points used.
  - `more points than the balance throws NotEnoughPoints`.
  - `points programme off: no earning, spending still works`.
  - `validity ends at the clamped month`: last purchase `2026-01-31T12:00Z`, 1 month → active at `2026-02-28T11:59:59Z`, ended at `2026-02-28T12:00Z`.
  - `a purchase after the discount ended resets spend first` → discount 0, spent after = bill.
  - `walletDelta round-trips`: apply then invert gives the original; applying an inverse to a changed wallet throws `EngineError`.
- [ ] **Step 2: Run** `pnpm --filter api test rewards-engine` — fail.
- [ ] **Step 3: Implement** the engine. No database code in this file.
- [ ] **Step 4: Run** — pass.
- [ ] **Step 5: Commit** `Add the rewards engine for discounts and points`.

---

### Task 4: Visits — one confirmation for stamps and a purchase, with undo

**Files:**
- Modify: `apps/api/src/stamping/service.ts`, `apps/api/src/stamping/routes.ts`
- Create: `apps/api/src/rewards/wallets.ts` (load/persist with guarded update like `persistDeltas`)
- Test: `apps/api/test/visits.test.ts`; keep `stamping.test.ts`, `redeem-undo.test.ts` green

**Interfaces:**
- Consumes: Task 2 tables and `getPrograms`; Task 3 engine; existing `idempotentAction`, `lockCustomer`, `cooldownSecondsLeft`, `persistDeltas`, `applyStamp`.
- Produces:
  - `POST /businesses/:id/visits` (owner, staff, approved business) body `visitBody` → `visitResult`.
  - `recordVisit(deps, staffId, businessId, body: VisitBody): Promise<VisitResult>`; `buildSummary(db: Executor, businessId: string, customerId: string, now: Date): Promise<CustomerSummary>` (also used by lookup and Task 6).
  - Lookup now fills `summary` fully; `progress` = stamps progress or null; `no_program` only when the business has no programme row of any kind.
- Rules:
  - `stamps > 0` with the stamps programme missing or off → 409 `program_off`; `billMinor` with neither discount nor points row → 409 `program_off`.
  - `billMinor > maxBillMinor` → 400 `bill_too_high` with `{ maxBillMinor }` in the error details.
  - Cooldown (`config.stampCooldownSeconds`) counts any non-undone `stamp` or `visit` event.
  - Event: `type: 'visit'`, `amount: stamps`, `bonus` (welcome bonus only when the customer had no cards and `stamps > 0`), `deltas` (card deltas, may be `[]`), money columns from the receipt, `wallet_delta`.
  - `rewardEarned` true when a card delta goes to `ready`.
  - Undo: `ACTION_TYPES` includes `'visit'`; undoing a visit inverts card deltas and the wallet delta in one transaction; any `EngineError` → 409 `undo_conflict`. The later-action check covers `visit` too.
  - Idempotent replay of a visit returns the recorded receipt (from the event's columns) and the current summary.

- [ ] **Step 1: Write failing tests** in `visits.test.ts`:
  - `a purchase with a 3 % discount returns the receipt and new spend` (seed spend 320 000 via a first purchase; bill 45 000 → discountMinor 1 350, payMinor 43 650).
  - `one visit gives a stamp and records the purchase` (stamps 1 + bill) → summary.stamps.progress.stamps 1, receipt present.
  - `paying with points` → balance drops, `pointsUsed` on receipt.
  - `more points than the balance` → 409 `not_enough_points`, nothing recorded (balance unchanged, no event).
  - `bill over the ceiling` → 400 `bill_too_high`.
  - `stamps when the stamp programme is off` → 409 `program_off`.
  - `cooldown applies after a purchase-only visit` → second visit 429 `cooldown`.
  - `same idempotency key twice records once and returns the same receipt`.
  - `undo of the latest visit restores spend, points and lastPurchaseAt exactly`.
  - `undo of a visit after a later visit for the same customer` → 409 `undo_conflict`, wallet unchanged.
  - `two simultaneous visits cannot spend the same points` (fire both with `Promise.all`, balance 84, each uses 84 → one succeeds, one `not_enough_points`).
  - `lookup shows all three parts of the summary and the phone tail`.
  - `with N = 10 the card is ready after 9 stamps, and redeeming starts a new card` (ruling 10).
  - `per-item programme accepts 3 stamps in one visit; per-visit programme also accepts a correction of up to 5` (ruling 11).
- [ ] **Step 2: Run** — fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm --filter api test && pnpm typecheck` — pass.
- [ ] **Step 5: Commit** `Record purchases and stamps as one visit, with undo`.

---

### Task 5: Member code

**Files:**
- Create: `apps/api/src/auth/memberCode.ts`
- Modify: `apps/api/src/auth/otp.ts` (or wherever users are inserted on first verify), `apps/api/src/me/routes.ts`, `apps/api/src/stamping/service.ts` (lookup), `apps/api/src/stamping/routes.ts` (limiter)
- Test: `apps/api/test/member-code.test.ts`

**Interfaces:**
- Consumes: `isEasyMemberCode`, `parseMemberCode` (Task 1); `users.member_code` (Task 2).
- Produces: `newMemberCode(db: Executor, random?: () => string): Promise<string>` (ruling 8; `random` injectable for tests, default `crypto.randomInt` padded to 6 digits); `ensureMemberCode(db, user): Promise<string>` (assigns one to a user created before this change). `/me` returns `user.memberCode` (6 digits, unformatted); `POST /me/qr/regenerate` assigns a new token and a new code and returns both. Lookup `{ code }` → `eq(users.memberCode, parsed)`; counted on `app.lookupLimiter` whether or not found, like phone lookups; malformed codes count too and answer `unknown_card`.

- [ ] **Step 1: Write failing tests:** `a new user gets a six-digit code that is not easy`; `an older user without a code gets one on /me and keeps it`; `regenerating the QR changes the code and the old code is unknown`; `staff find a customer by code with or without the dash`; `code lookups share the 30 per hour limit with phone lookups` (29 phone + 1 code ok, the next code 429); `a colliding random code is retried` (inject a `random` that returns an existing code first).
- [ ] **Step 2: Run** — fail. **Step 3: Implement.** **Step 4: Run** `pnpm --filter api test && pnpm typecheck` — pass.
- [ ] **Step 5: Commit** `Give every customer a six-digit member code`.

---

### Task 6: Shop cards and reward history for the customer

**Files:**
- Modify: `apps/api/src/me/routes.ts`
- Test: `apps/api/test/shop-cards.test.ts`

**Interfaces:**
- Consumes: `buildSummary` (Task 4), `resolveInk` (Task 2).
- Produces: `GET /me/shop-cards → ShopCard[]` — one per approved business where the customer has a card or a wallet; sorted: any ready stamp reward first, then `lastActivityAt` desc (latest non-undone `stamp`/`visit`/`redeem` event, else newest card or wallet), then name, then id. Query count must not grow with the number of businesses (batch like `buildMyCards`). `GET /me/rewards/history → RewardHistoryItem[]` — the customer's last 20 non-undone `redeem` events, newest first, with the reward texts of the stamp programme. `/me/cards` stays until Task 12.

- [ ] **Step 1: Write failing tests:** `a customer with stamps at one shop and a discount at another gets two shop cards`; `ink colour falls back to the category colour`; `a ready reward sorts first`; `a suspended business is left out`; `history lists redemptions newest first and leaves out undone ones`.
- [ ] **Step 2–4:** run, implement, run `pnpm --filter api test && pnpm typecheck`.
- [ ] **Step 5: Commit** `Serve shop cards and reward history to customers`.

---

### Task 7: Mobile — shop cards on My cards, the member code on the QR

**Files:**
- Create: `apps/mobile/src/cards/ShopCard.tsx`, `apps/mobile/src/cards/useShopCards.ts`, `apps/mobile/src/theme/components/DiscountBar.tsx`
- Modify: `apps/mobile/app/(tabs)/index.tsx`, `apps/mobile/app/qr.tsx`, `apps/mobile/src/i18n/ro.json`, `ru.json`; remove `CardRow.tsx` and `useMyCards.ts` once unused
- Test: `apps/mobile/__tests__/cards.test.tsx` (rewrite for shop cards), `apps/mobile/__tests__/qr.test.tsx`

**Interfaces:**
- Consumes: `GET /me/shop-cards`, `me.user.memberCode`, `formatMdl`, `formatMemberCode`.
- Produces: `<ShopCard card={ShopCard} locale />` — Level 2 ticket (mock-up `L2-Cards`): header with category badge in the ink colour, name, headline figure (stamps `6/10`, else discount `3%`, else spend `640 MDL`, else points); dashed tear line; one section per non-null part: stamp grid (`StampHoles`, marks filled with the ink colour), `DiscountBar` (level dots on a track, labels `3% · 1 000`, line "Încă 1 800 MDL până la reducerea de 5%"), points row (`84 puncte`, "5% din fiecare bon · 1 punct = 1 leu"). Ready stamp reward → gold card. One accessible label per card that reads the headline and the ready state once.
- Member code: under the member card name and under the full-screen QR ("SAU SPUNE CODUL" / "ИЛИ НАЗОВИТЕ КОД", code `482-177` large with tabular digits); full-screen QR size rule stays `min(360, width − 48, 60 % of height)` but the code must fit on 320×568 without overlap.

- [ ] **Step 1: Write failing tests:** `shows a stamp section, a discount bar and points for a shop running all three`; `a shop with only a discount shows no stamp grid`; `a ready reward card comes first and is announced once`; `the member code shows as 482-177 under the QR`; `amounts use formatMdl`.
- [ ] **Step 2–4:** run `pnpm --filter mobile test`, implement, run `pnpm test && pnpm typecheck`.
- [ ] **Step 5: Commit** `Show one shop card per business and the member code`.

---

### Task 8: Mobile staff — code lookup, bill amount, points, one confirmation

**Files:**
- Modify: `apps/mobile/src/staff/scanMachine.ts`, `useScanFlow.ts`, `CustomerPanel.tsx`, `PhoneLookup.tsx` (becomes a code-first lookup with a phone fallback), `apps/mobile/app/staff.tsx` (staff mode is its own screen since staff sign-in; it has no tab bar), i18n files
- Create: `apps/mobile/src/staff/BillKeypad.tsx`
- Test: `apps/mobile/__tests__/scan.test.tsx`, `apps/mobile/src/staff/scanMachine.test.ts` (create if the machine has no unit test)

**Interfaces:**
- Consumes: lookup `{ code }` and `summary`, `POST /visits`, `visitResult`, `parseBillInput`, `parseMemberCode`, `formatMdl`, `programs.maxBillMinor` (from `GET /businesses/:id/programs`, cached per business).
- Produces (machine): `customer` step gains `bill: string` (keypad text) and `usePoints: boolean`; events `billKey`, `billClear`, `togglePoints`; action `'visit'` replaces `'stamp'` in submissions (sends `stamps` = picked amount, or 1 when the stamp programme is on and nothing was picked, or 0 when it is off; `billMinor` when `bill` parses; `pointsToUse` = min(balance, cap) when `usePoints`). `LastAction.kind` gains `'visit'`; `Outcome` gains `{ kind: 'visit'; stamps: number; receipt: Receipt | null; rewardEarned: boolean }`. Retry keeps the same key, as today.
- Screens (mock-ups `L2-StaffCustomer`, `L2-StaffAmount`, `L2-StaffDone`, `L2-StaffRedeem`, `L2-StaffPhone`): customer panel shows name with phone tail, the parts the business runs, **Dă o ștampilă** when stamps are on, **Introdu suma bonului** when discount or points are on; the keypad step shows the amount, the customer's discount and the amount to collect live, and "Plătește cu N puncte" when the balance > 0; confirm is one tap. Result screen shows the receipt lines and the stamp progress. Scan screen's second button is **Introdu codul** (six boxes, dash after three, "Caută după telefon" link).
- Staff screens stay plain (no celebration, no decorative motion).

- [ ] **Step 1: Write failing tests:** the five keypad inputs of Review Focus line 1; `a bill over the ceiling disables confirm and shows the ceiling`; `stamp and bill go out as one visit with one key`; `a shop with only points shows no stamp button`; `paying with points caps at the amount to collect`; `a lost answer retries the visit under the same key`; `undo of a visit`; `lookup by code with and without the dash`; `not_enough_points shows its message and keeps the customer on screen`.
- [ ] **Step 2–4:** run `pnpm --filter mobile test`, implement, run `pnpm test && pnpm typecheck`.
- [ ] **Step 5: Commit** `Let staff record a bill, use points and find customers by code`.

---

### Task 9: Mobile — Rewards tab

**Files:**
- Create: `apps/mobile/app/(tabs)/rewards.tsx`
- Modify: `apps/mobile/app/(tabs)/_layout.tsx` (customer tab order: My cards, raised QR button, Rewards, Profile; staff mode has no tabs, it is `app/staff.tsx`), i18n files
- Test: `apps/mobile/__tests__/rewards.test.tsx`

**Interfaces:**
- Consumes: `GET /me/shop-cards`, `GET /me/rewards/history`.
- Produces: sections (mock-up `L2-Rewards`) — **Pregătită acum** (gold card per ready stamp reward, button opens `/qr`), **Reducerile mele** (percent > 0 and active, ink-coloured card with `endsAt` when set: "valabil până la 14 dec. 2027"), **Punctele mele** (balance > 0), **Aproape gata** (stamp cards with 1–2 left, discount within 20 % of the next level's spend), **Primite** (history). Empty state uses the reward wording ("Prima recompensă te așteaptă").

- [ ] **Step 1: Write failing tests:** `each section appears only when it has something`; `an ended discount is not listed`; `the raised QR button sits between My cards and Rewards and opens /qr` (extend the existing tab tests).
- [ ] **Step 2–4:** run, implement, run `pnpm test && pnpm typecheck`.
- [ ] **Step 5: Commit** `Add the Rewards tab`.

---

### Task 10: Web — the programmes page

**Files:**
- Create: `apps/web/src/routes/Programs.tsx`, `apps/web/src/components/ShopCardPreview.tsx`
- Modify: `apps/web/src/App.tsx` (route `program` renders `Programs`), `apps/web/src/components/Shell.tsx`/`BusinessLayout.tsx` (nav label "Programe de recompense" / "Программы наград"), `apps/web/src/api.ts`, i18n files; delete `apps/web/src/routes/Program.tsx` and its test when replaced
- Test: `apps/web/src/routes/Programs.test.tsx`

**Interfaces:**
- Consumes: `GET/PUT /businesses/:id/programs`, `programsSchema`, `INK_COLORS`, `CATEGORY_INK`, `formatMdl`, `parseBillInput`.
- Produces (mock-up `L2-Dashboard`): one block per kind with an on/off switch (a real `<input type="checkbox" role="switch">` with label); stamps fields as today; discount levels as rows (spend in MDL typed with `parseBillInput`, percent), **Adaugă un nivel** up to 5, remove per row, validity select (Forever / 3 / 6 / 12 / 24 months); points percent; maximum bill; ink colour as eight radio swatches with labels; a live `ShopCardPreview`; one **Salvează** with field errors from the schema shown beside fields; staff see the page read-only.

- [ ] **Step 1: Write failing tests:** `loads and shows all three programmes`; `adding a level beyond five is not offered`; `levels out of order show an error and nothing is sent`; `switching a programme off sends it with enabled false`; `the preview follows the chosen ink colour`; `staff see the page without save`.
- [ ] **Step 2–4:** run `pnpm --filter web test`, implement, run `pnpm test && pnpm typecheck && pnpm --filter web build`.
- [ ] **Step 5: Commit** `Replace the stamp card page with reward programmes`.

---

### Task 11: The Level 2 look on the remaining app screens

The screens Tasks 7–9 do not build get the canvas look. Behaviour does not change: same routes, same API calls, same
guards, same keys; only layout, artwork and the components below. Existing tests keep passing, changed only where they
assert on copy or structure the mock-up replaces.

**Files:**
- Create: `apps/mobile/src/theme/components/LoginArt.tsx` (react-native-svg, already a dependency), `apps/mobile/src/theme/components/SettingsGroup.tsx`
- Modify: `apps/mobile/app/(auth)/phone.tsx`, `code.tsx`, `name.tsx`, `apps/mobile/app/(tabs)/profile.tsx`, `apps/mobile/app/(tabs)/_layout.tsx` (tab bar look only), `apps/mobile/app/staff.tsx`, `apps/mobile/src/staff/Scanner.tsx`, `PlaceChooser.tsx`, `apps/mobile/app/qr.tsx` (offline state only), `apps/mobile/src/theme/README.md` (record the new components and the login art), i18n files
- Test: `apps/mobile/__tests__/login.test.tsx`, `scan.test.tsx`, create `apps/mobile/__tests__/profile.test.tsx` and `apps/mobile/src/theme/components/SettingsGroup.test.tsx`

**Interfaces:**
- Produces: `<LoginArt variant="customer" | "staff" />` — the green header art of `L2-Login` (three shop fronts, a stamp card with dots, the gold card with the gift and the % badge, soft rings) and the dark staff version of `L2-LoginStaff` (badge "Mod casier"); decorative, `accessible={false}`, scales to width, height capped so the phone field stays above the keyboard on 320×568. `<SettingsGroup rows={{ icon, label, value?, onPress, tone?: 'danger' }[]} />` — white rounded group of rows with an icon tile, label, value and chevron, each row a button with its label and value as one accessible name, at least 44 pt.
- Screens and their mock-ups:
  - Sign-in `L2-Login` / `L2-LoginStaff`: art on top with the wordmark and the RO / RU / EN switch over it, title and subtitle, the Client / Casier switch, phone field, **Continuă**, terms line. The staff switch swaps art and copy as today.
  - Code `L2-Code`, `L2-CodeStaff`, `L2-CodeWrong`, `L2-CodeExpired`: six boxes, resend countdown, the wrong and expired states as in the mock-ups.
  - Name: same look as Code (title, one field, primary button).
  - Profile `L2-Profile`: the green identity card (initials, name, phone), then `SettingsGroup`s holding only rows whose feature exists today — **Limba** (opens the language choice, value the current language) and **Termeni și confidențialitate**; then **Ieși din cont** as the outlined danger button. Rows for appearance, card design, notifications, wallet, help, support chat and my data come with their features, not now.
  - Tab bar: white bar, raised round green QR button labelled "Codul meu", active tab in `primaryInk`.
  - Staff `L2-StaffScan`, `L2-StaffCamera`, `L2-StaffScanDetected`, `L2-StaffShopPick`, `L2-StaffNoAccess`, `L2-StaffNotFound`, `L2-StaffOffline`, `L2-StaffError`, `L2-StaffDoubleScan`, `L2-StaffRewardUsed`: dark header with the shop's tinted initial, "Mod casier", shop name and **Ieși**; corner guides and the hint line on the camera; the last-visit strip with **Anulează**; torch and **Introdu codul** at the bottom; each error state as its mock-up, still a `Notice` whose title says whether anything was recorded. No authored motion.
  - QR offline `L2-QROffline`: the saved code still shown with the offline notice.
- Rules: colours only from tokens (add a token, with its contrast noted and checked in `tokens.test.ts`, if the art needs one); Russian and English must fit without clipping (no `numberOfLines`); dark mode works on every restyled screen.

- [ ] **Step 1: Write failing tests:** `sign-in shows the art, the language switch and the role switch, and the art is hidden from screen readers`; `the staff role swaps the art and the copy`; `profile lists language and terms, and sign out asks to confirm`; `a settings row reads its label and value as one name`; `the staff header shows the shop and Ieși`; `an error state says whether anything was recorded` (keep the existing assertions).
- [ ] **Step 2–4:** run `pnpm --filter mobile test`, implement screen by screen against the mock-ups, run `pnpm test && pnpm typecheck`; screenshot sign-in, profile and the staff scan screen in light and dark (web export or simulator) and compare with the mock-ups.
- [ ] **Step 5: Commit** `Bring the remaining app screens to the Level 2 look`.

---

### Task 12: Remove the old shapes and extend the end-to-end walk

**Files:**
- Modify: `apps/api/src/me/routes.ts` (remove `/me/cards` and `buildMyCards`), `packages/shared/src/schemas.ts` (remove `myCardSchema` if unused), `apps/api/test/my-cards.test.ts` (delete or fold into shop-cards), `scripts/e2e.mjs`, `README.md` (two-phone check gains a bill and a code lookup)

**Interfaces:**
- Consumes: everything above.
- Produces: e2e steps added after the existing ones: owner turns on discount (1 000 MDL → 3 %) and points (5 %); staff records a 1 200 MDL bill (no discount yet), then after the cooldown a 450 MDL bill with 3 % off and pays with points; customer's shop card shows 3 %, spend and points; staff finds the customer by member code; undo the last visit restores the wallet; QR regenerate changes the code.

- [ ] **Step 1:** Remove the old endpoint and schema; run `pnpm test && pnpm typecheck` — pass.
- [ ] **Step 2:** Add the e2e steps; run `pnpm e2e` — "All N steps passed".
- [ ] **Step 3: Commit** `Retire the old card list and walk the reward sandbox end to end`.
