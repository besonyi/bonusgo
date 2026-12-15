# Reward sandbox: decisions made during the build

Written 2026-12-15 while building the plan `docs/superpowers/plans/2026-12-15-reward-sandbox.md` on branch `step2-build`. The plan header holds pre-flight rulings 1–17. Below is every decision taken on the owner's behalf during the build, then every small finding set aside for later, copied from the build ledger in the order they were made. Each ruling ends with what it costs if it turns out wrong.

## Rulings

- rulings 12–17 written into the plan header (commit 4854bcb) — briefs carry them — cost if wrong: small rework in named tasks.
- Important 1 — add optional `locale` (validated against LOCALES) to the request-code body; the app/web send the current UI language; it wins over the stored user locale; absent → stored locale → ro — the app's language is the best signal before sign-in — cost if wrong: one field to drop.
- easy member codes include wrap-around runs (567890, 109876) — excludes 10 more codes of 1 000 000, harmless and closer to "easy to guess" — cost if wrong: trivial.
- mobile category labels for the new categories go into Task 7 (shop cards show the category) — carry into Task 7 dispatch — cost if wrong: missing label caught by Task 7 tests.
- WalletDelta shape becomes `{ created: boolean; before: SerialWallet | null; after: SerialWallet | null }` — created delta has before null; its inverse has after null; applyWalletDelta(null, created) → wallet, applyWalletDelta(matching, inverse-of-created) → null (delete), mismatch → EngineError — mirrors the stamp engine's created-card deletion; plan's non-null `after` had no slot for deletion — cost if wrong: Task 4 persists through this shape, cheap now.
- lastPurchaseAt updates on every purchase even with the discount off/missing (reviewer judged consistent with rulings 2 and 5) — accepted as product behaviour — cost if wrong: frozen discounts last while a customer keeps buying.
- two migrations (0004 ruling-17 data, 0005 stamp_events.discount_percent) accepted — replay must return the recorded receipt and percent is not derivable — cost if wrong: none.
- undo response with non-null progress (0/2 card at a shop without stamps) — carry to Task 8: undo response gains `summary: customerSummarySchema` and `progress` nullable, mobile uses summary — cost if wrong: Task 8 scope grows slightly.
- /stamps with no stamp programme row keeps 404 no_program (existing contract); switched off → 409 program_off — cost if wrong: one code to align later.
- mobile staff must show a message for program_off (and bill_too_high, not_enough_points) — carry to Task 8 — cost if wrong: generic error shown.
- reward history keeps redemptions at businesses later suspended — it is the customer's own past; shop cards hide them — cost if wrong: one filter.
- "84 de puncte" (correct Romanian plural) over the brief's "84 puncte"; level labels 3% over 1 000 MDL — accepted.
- spec §6.1 (owner decided 2026-12-15) — shop cards closed by default to one compact row (name, one figure, one progress line), open in place on tap; a card with a reward ready stays open — the plan predates it, spec binds → goes into Task 7 fix round with the review findings — cost if wrong: one toggle to remove.
- ready-first ordering is the server's (Task 6 tests it); the mobile test is renamed to what it proves (keeps server order) — no client sort — cost if wrong: none.
- with a bill entered, the stamp stepper may go to 0 (a second purchase the same day, or a stamp the customer should not get) — visitBody already allows stamps 0 with billMinor — goes into the fix round — cost if wrong: one min value.
- the 120 s cooldown stays on every visit, stamps 0 included — it also stops a bill being recorded twice by a double scan with a fresh key; a second purchase after 2 minutes goes through — fix is copy + notice only — cost if wrong: drop 'visit'-with-0-stamps from COOLDOWN_TYPES.
- fold minors 2 (ceiling fallback → LIMITS default 1 000 000, and over/caption use the server's ceiling after bill_too_high) and 6 (drop maxLength so a pasted code works) into round 1 — both mislead staff at the till.
- "Pregătită acum" shows one gold card per shop with "Recompense gata: N" when more than one — twelve identical buttons would bury the screen; one QR serves them all — cost if wrong: map per reward.
- My cards end date format (01.03.2027) vs Rewards (14 dec. 2027) — align to the long form in Task 11 (Level 2 look pass) — cost if wrong: one formatter.
- switching a programme off and saving keeps its last saved settings (unsaved edits in the hidden block are dropped) — "off" pauses the programme as it was — cost if wrong: send the form values instead.
- mock-up's level-removal confirm with customer count, average bill and "Cum se combină" explainer are left out (no API; not in the brief) — later round.
- terms row and sign-in terms line hidden until EXPO_PUBLIC_TERMS_URL is set — no terms page exists yet; the owner must supply one before launch — cost if wrong: none.
- mock-up features that do not exist (last-visit strip with Anulează, offline queue, client history, extra profile rows) are not built — look-only task — later rounds.
- fold minors 2 (restore scrim behind camera hint — unreadable on bright picture at the till), 3 (torch name starts with "Lanternă", state via checked) and 5 (drop press scale on the staff scanner button) into round 1 — cheap and on the till.
- amend the cooldown ruling — cooldown per kind: stamps refused while a non-undone event with stamps > 0 is inside the window; a bill refused while a non-undone event with a bill is inside it. A double scan still can't record the same thing twice; a bill after a stamp-only visit goes through with stamps 0 — cost if wrong: back to one cooldown.
- no auto-return to the scanner when the outcome has a receipt; "Scanează următorul" leaves — cost if wrong: one condition.
- fold into the one fix wave: T8 cooldown notice at 0:00, stale balance after not_enough_points, 429/keypad + new-key tests; M1 welcomeBonus ≤ stampsRequired − 2; M2 offer the bill only when a programme is on or the customer holds a percent/balance; M3 new-QR copy says the member code changes too; M5 deploy note in README; M7 visitResult/lookup carry the server's cooldown seconds; README staff steps (no Scan tab, staff mode) — cost if wrong: small reverts.
- M4 (confirm when shortening discount validity), M6, M8 deferred to the next round with the level-removal confirm.
- declined-to-judge lines accepted as listed (product limits, earlier rulings, outside the plan); UTC "valid until" date noted for the next round.
- park the residual Minor — a clamp migration for welcome bonuses already above stampsRequired − 2 (no such rows in any local DB; only data saved before this branch could hold one) — do before production — cost if wrong: an owner with such a row and stamps off cannot save until stamps are switched on. **Done after the build:** migration `0006_clamp_welcome_bonus` lowers such bonuses to `max(0, stampsRequired − 2)`, with a test.
- moving to the bill from a stamp-only result leaves the stamp's Undo screen — accepted for now; the last-visit strip with Undo (next round) fixes it — cost if wrong: a mistaken stamp needs a rescan to undo... not possible after leaving.

## Deferred small findings

- **Task 0:** otp.ts second lookup outside tx + `known!` assertion; shared `asLocale` helper, isLocale duplicated in mobile/web
- **Task 0:** ru/en SMS add a word; Cyrillic UCS-2 segment cost
- **Task 0:** `Locale` defined in reward-text.ts not beside LOCALES; app i18n modules redefine Locale
- **Task 0:** no test PATCH /me accepts 'en'; no test of web initialLocale en-US→en
- **Task 0:** web en copy: staff.empty awkward, home.staffTitle "business team", common.loading lacks "…"
- **Task 0:** no client test sends a non-default language on request-code (code.tsx resend path untested for ru/en)
- **Task 1:** no API test for { code } → unknown_card branch (Task 5 will cover lookup by code)
- **Task 1:** customerSummary.points.percent unbounded; phoneTail no length
- **Task 1:** shared helper/schema coverage gaps (negative formatMdl, '.5'/','/'1,'/long digits, more non-easy codes, level-count and maxBill bounds, billMinor 0); formatMdl no integer guard
- **Task 2:** getPrograms 4 sequential queries; levels jsonb unvalidated on read; null part on fresh business no-op untested; no cross-business 403 test
- **Task 2:** resolveInk untested — carry to Task 6 (shop cards use it; its test "ink colour falls back to the category colour" covers it)
- **Task 3:** walletExists inconsistent input caught only at undo; summarizeDiscount untested for expired/off; level-lowering test lacks "before" assertion; no test pins lastPurchaseAt with discount off
- **Task 4:** welcome-bonus/applyStamp/persistDeltas block duplicated in stampCustomer and recordVisit
- **Task 4:** stamping/service.ts 599 lines; buildSummary/recordVisit could move to rewards/summary.ts before Task 6
- **Task 4:** wallets.ts imports Tx from stamping/service (type-only cycle); own Executor redefinition
- **Task 4:** no test of a visit replay with a different body; engine carry-over test narrowed
- **Task 4:** no test that a stamp replay still answers after the programme is switched off
- **Task 5:** "write collision" test doesn't hit the unique-violation retry; signup collision/exhaustion loop untested; withFreshCode unsafe inside a transaction (doc comment); current.memberCode TypeError if row deleted
- **Task 6:** two summary assembly paths (summary.ts vs summaryFor) with no parity test; routes.ts comment says seven queries (9); query-count spy only on db.select
- **Task 6:** no tests for history at a later-suspended shop, tie-breaks, fallback lastActivityAt, pending business; history innerJoin(stampPrograms) drops rows without a programme; no TDD evidence pasted
- **Task 7:** ro "Valabilă până pe {{date}}" → "până la"; tokens.test lacks ink on accentSoft; raw numbers (gap 10, fontSize 34, marginRight -6); missing tests (no programmes, stamps off, ended discount, stamps-only); off points with 0 balance shows noise; StampHoles rewardSlot comment
- **Task 7:** card open state resets on unmount
- **Task 8:** not_enough_points keeps stale balance; points switch shown when programme off (correct per rulings 4/6); shownBill plain space + '0 MDL' label; no test new key after success / 429 on keypad; DRY (name fallback x4, readyText x2, busy/again x3); back button not visually disabled in retry; disabled colour mismatch; CustomerPanel ~650 lines (split AmountStep/ReceiptCard later)
- **Task 8:** two 1 s cooldown intervals run at once (whole-panel re-render); red cooldown notice reads "peste 0:00" until next edit; 320×568 shots not re-taken after stepper moved into keypad step
- **Task 9:** one failed query hides the whole tab; useMemo(new Date) deps unused, now stale on long-open tab; scan.test cosmetic line; stampsLeft duplicates Task 7 formula; inkFor('') magic fallback
- **Task 10:** level spendMinor has no upper bound in shared schema (a level above maxBill is unreachable) — candidate for Task 12; server 400 issues not mapped to fields; onSuccess overwrites in-flight typing; maxBill placeholder message indirection; staff redirect/403 tests unconfirmed
- **Task 11:** ArtScreen no scroll when keyboard already open on mount; Continuă at the fold at 320×568 (reachable)
- **Task 11:** label-in-name asserted for ro only; scrim contrast test reads per-scheme scrim vs dark text; no-motion assertion never shown failing alone; other staff Pressables may still scale
- **Task 12:** lost unit cases from my-cards.test (empty list 200, name tie-break on equal times, undone-only-stamp shop disappears, lastActivityAt ignores undone stamps) — e2e covers the empty list
