# Next build round: the designed look and the reward sandbox (spec §11 step 2)

Short design, approved by the owner on 2026-12-15 ("yes, go ahead").

## Intent

Turn the canvas into working product for the coming pilot (§11 step 4): the app and the owner website, working on
real data from the API, with the look the owner chose and the discount card and points programmes.
Success: a pilot café can set up its programmes on the website, and its staff and customers use them in the app.

## What is already true

The stamping loop is connected from end to end: SMS sign-in, QR card, staff scanner (stamp, redeem, undo), stamp card
setup, business sign-up and a simple admin approval, through `apps/api`, called by `apps/mobile` and `apps/web`.
The owner website already has the colourful restyle. Everything sits on open PRs #1 and #2 (branch `staff-sign-in`
holds all of it, plus the spec commits for the admin panel and the two websites).

## Goals

1. The Level 2 look (design canvas, Romanian page) on every app screen that exists: sign-in, code, My cards, QR,
   Profile, staff scanner and its states.
2. The reward sandbox, exactly as planned in `docs/superpowers/plans/2026-12-15-reward-sandbox.md`: discount card with
   levels, points, purchases with a typed bill amount, one shop card per business, the six-digit member code, the
   Rewards tab, the programmes page on the website. API, app and website together, with tests.
3. English as the third language (plan Task 0), so the app ships RO / RU / EN as the canvas shows.

## Non-goals (later rounds, each its own design)

Admin panel as a separate website, support chat, Discover and the map, hot offers and photo uploads, customers and
stats pages, the phone-width dashboard, wallet passes, hosting and test builds for the pilot (that comes right after
this round).

## Anti-goals

- Customer text says rewards/bonuses, never stamps (spec §5).
- No change that breaks the stamping loop that works today; every task leaves tests and typecheck green.

## Approaches

- **Follow the written plan, add one look task (picked).** The plan already sequences the API, app and website work so
  each task stays green; the only gaps are that it predates staff sign-in (it names `app/(tabs)/scan.tsx`, now
  `app/staff.tsx`) and it leaves untouched screens unstyled. Add a task that restyles the existing app screens and
  fix the stale paths.
- Restyle the app first as its own round, then the sandbox: two reviews of the same screens, and the sandbox restyles
  half of them anyway.
- Rewrite the plan from scratch: costs a day and loses reviewed rulings.

## Decided how

Work on a new branch from `staff-sign-in`. TypeScript throughout, the existing stack (Fastify, Drizzle, Postgres,
Expo Router, Vite). Built task by task with a review after each task and a whole-branch review at the end.

## Left to the builder

Component structure for the restyle, as long as it goes through the existing theme tokens (`apps/mobile/src/theme`).
