# BonusGo

BonusGo is a stamp-card loyalty app for small businesses in Moldova. A customer logs in with a phone number and shows a QR code; a staff member scans it in the same app and taps one button to stamp, redeem or undo.

This repository is step 1 of the product: the stamping loop, from a business signing up on the web to a customer's card filling up.

## What is in here

| Path | What it is |
| --- | --- |
| `apps/api` | JSON HTTP API (Node, Fastify, Drizzle, Postgres). All stamp rules live here. Port 3000. |
| `apps/web` | Web app for business owners (sign-up, program, staff) and the platform admin (`/admin`). Vite, port 5173. |
| `apps/mobile` | Expo app for customers (card list, QR) and staff (scan, stamp, redeem, undo). |
| `packages/shared` | Types, zod schemas, error codes, limits and QR format used by all three. |
| `scripts/e2e.mjs` | Automated walk-through of the loop against a real API and Postgres. |

The app and web app are in Romanian and Russian.

## Prerequisites

- Node.js 26 or newer and pnpm 12.28 (pinned in `package.json` as `engines` and `packageManager`; developed and tested with Node 26.14 and pnpm 12.28.0)
- Docker (for Postgres)
- For the mobile app: Expo Go (or a development build) on a phone, on the same Wi-Fi as your computer

## First-time setup

```sh
pnpm install
cp .env.example .env        # edit PLATFORM_ADMIN_PHONES, see below
pnpm db:up                  # Postgres 16 in the container "bonusgo-postgres"; creates bonusgo_dev and bonusgo_test
pnpm --filter api db:migrate
```

`pnpm db:down` stops the database; its data stays in a Docker volume.

## Running in development

**API and web app together:**

```sh
pnpm dev                    # API on :3000, web app on :5173
```

Open http://localhost:5173 (use `localhost`, not your LAN address: the session cookie is marked Secure, which browsers accept only on `localhost` over plain http). The API allows exactly one web origin, `WEB_ORIGIN`; if you serve the web app from another address, set `WEB_ORIGIN` to it. The web app finds the API through `VITE_API_URL`, which must be the API's address.

**Mobile app:**

```sh
EXPO_PUBLIC_API_URL=http://192.168.1.20:3000 pnpm --filter mobile start
```

Replace `192.168.1.20` with your computer's LAN address (`ip addr` on Linux, `ipconfig getifaddr en0` on macOS). A phone cannot reach `localhost` on your computer. The API listens on all interfaces; allow port 3000 through the firewall if the phone cannot connect. Scan the QR code Expo prints. The mobile app sends no Origin header, so `WEB_ORIGIN` does not matter to it. `EXPO_PUBLIC_API_URL` is read when Metro starts; restart it after changing it.

## Environment variables

Copy `.env.example` to `.env` at the repository root. The API and the web app both read it.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | Postgres connection string of the database the API uses (`bonusgo_dev` in development). |
| `TEST_DATABASE_URL` | Database for the API tests (`bonusgo_test`). Tests wipe it; never point it at real data. |
| `DEFAULT_COUNTRY` | Country used to read phone numbers typed in local form (`MD`: `069 123 456` becomes `+37369123456`). |
| `SMS_ALLOWED_PREFIXES` | Comma-separated international prefixes that may receive login codes (`+373`). |
| `SMS_DAILY_CAP` | Most login SMS sent per calendar day (Europe/Chisinau). Default 500. |
| `PLATFORM_ADMIN_PHONES` | Comma-separated phones that are platform admins and can approve businesses. |
| `WEB_ORIGIN` | The one web origin the API accepts cookie requests from; must equal the address of the web app. |
| `VITE_API_URL` | Address the web app calls the API at; must equal the API's address. Default `http://localhost:3000`. |
| `ALERT_WEBHOOK_URL` | Optional. Where the API POSTs `{ "text": ... }` for admin alerts. Empty means log only. |
| `TRUST_PROXY` | `true` only behind a proxy whose `X-Forwarded-For` can be trusted; it feeds the per-IP SMS limit. |

Not in `.env.example`: `EXPO_PUBLIC_API_URL` (mobile, set on the command line as above), `PORT` (API port, default 3000) and `STAMP_COOLDOWN_SECONDS` (seconds before the same customer can be stamped again; default 120, only the e2e script lowers it).

## Reading a login code in development

Login codes are not sent by SMS; the API writes them to its log. Ask for a code in the app or on the web, then look at the terminal running the API:

```
[sms] +37369123456: BonusGo: 482913
```

The code is valid for 5 minutes and 5 wrong attempts.

## Becoming platform admin

Put your phone number in `PLATFORM_ADMIN_PHONES` in `.env` (any form `DEFAULT_COUNTRY` understands), restart the API, and log in on the web app with that number. `/admin` then lists the businesses waiting for approval. An invalid number stops the API from starting.

## Tests and checks

```sh
pnpm test                       # all workspaces (the API tests need Postgres: pnpm db:up)
pnpm typecheck
pnpm --filter web build         # production build of the web app
pnpm e2e                        # HTTP-level walk-through of the whole loop
```

`pnpm e2e` starts its own API on a free port, against its own database `bonusgo_e2e` (dropped and recreated on every run; `bonusgo_dev` and `bonusgo_test` are never touched), with a 3-second stamp cooldown. It reads login codes from the API output, prints one line per check and stops the API when done. Set `E2E_POSTGRES_URL` (default `postgres://bonusgo:bonusgo@127.0.0.1:5432`) if your Postgres is elsewhere.

## Check on two phones

**This check has not been done yet.** The automated walk-through (`pnpm e2e`) covers the API, not the screens, the camera or the phones. Before showing the app to anyone, run this by hand with `PLATFORM_ADMIN_PHONES` set to your number and the app on two phones (or one phone and one simulator) pointed at the API over the local network.

- [ ] 1. Web: log in, sign up a business, see "pending".
- [ ] 2. Web `/admin`: approve it. Set the program to 3 stamps, welcome bonus 1. Invite the second phone's number as staff.
- [ ] 3. Phone A (customer): log in, see the QR, the six-digit member code and an empty list.
- [ ] 4. Phone B (staff): choose "Intră ca casier" on the sign-in page and log in. Expected: the staff screen opens straight on the camera, with the shop in the header, "Ieși", and no customer tabs. Scan phone A, tap "Dă o ștampilă". Expected: 2/3 on both phones after refresh.
- [ ] 5. Phone B: "Scanează următorul", scan phone A again at once. Expected: the stamp countdown, "Dă o ștampilă" and the stepper disabled.
- [ ] 6. After 2 minutes: set the stepper to 2 and give them. Expected: reward ready, 1/3. Redeem, then Undo, then Redeem again.
- [ ] 7. Phone B: scan any non-BonusGo QR. Expected: "unknown card", scanner still live.
- [ ] 8. Phone A: Profile, new QR code. Phone B scanning a screenshot of the old code gets "unknown card".
- [ ] 9. Web: in the programmes, turn on the discount (1 000 MDL gives 3 %) and points (5 %). Phone B: scan phone A, type a bill of 1200, confirm. Expected: no discount on this bill, 60 points earned; phone A's shop card shows 3 %, 1 200 MDL spent and 60 points after refresh.
  The result with the receipt stays on screen until "Scanează următorul" is tapped; it does not go back to the scanner by itself.
- [ ] 10. After 2 minutes, phone B: look phone A up by its six-digit member code instead of scanning, type 450, use the 60 points, confirm. Expected: 3 % off (13,50 MDL), pay 376,50 MDL, 18 points left. Undo it: phone A is back to 60 points and 1 200 MDL spent. After a new QR code (step 8) the old member code is "unknown card" too.
- [ ] 11. A stamp, then the bill at once: after 2 minutes, phone B scans phone A and taps "Dă o ștampilă", then, on the result, taps "Introdu suma bonului" right away (no rescan, no wait), types 100 and confirms. Expected: the stepper on the bill shows 0 with the note that the bill goes without a stamp; the bill is recorded (the receipt shows), and phone A has the stamp and the points of that bill. Scanning phone A again at once shows both waits: no stamp and no bill for 2 minutes.
- [ ] 12. Switch both phones to Russian and check no Romanian text remains on the screens used above.
- [ ] Timing: from opening the app on phone B (staff screen, camera live) to the confirmed stamp (step 4) takes under 5 seconds on a mid-range Android phone. If slower, note where the time goes.

Device-only checks (not possible in tests):

- [ ] Scanning speed: from pointing at a customer's QR to the customer panel, in a dim room and in daylight, on the slowest Android in use; also from "Scan next" to the next read.
- [ ] Torch: turns on and off, goes off when the app goes to the background or the staff screen is left, icon visible over a bright picture.
- [ ] Haptics: a light tick on a read, a success buzz on a stamp, an error buzz on a failure or unknown code; not annoying at a hundred scans a day.
- [ ] Permission flow: the first opening of the staff screen shows the reason and the system dialog (in Romanian and Russian on iOS); after refusing, "Open settings" opens the app's settings and the camera starts on return without another tap. The camera indicator goes off in the background and when the staff screen is left, and the picture comes back on return.
- [ ] Brightness and readability: the customer's full-screen QR reads from the staff phone at arm's length; the result screen is readable in sunlight and in dark mode.
- [ ] Customer tabs on a narrow phone, in both languages, nothing cut off: "Carduri" (My cards), the raised QR button "Codul meu" in the middle, "Recompense" (Rewards), "Profil" (Profile). The staff screen has no tabs.
- [ ] One-handed use: "Dă o ștampilă", the stepper, the bill keypad with its confirm, and "Scanează următorul" under the thumb on a small and a large phone; a fast double tap on "Dă o ștampilă" gives one stamp.
- [ ] Largest system font size: the customer panel and the result scroll and nothing is cut off.
- [ ] Removing a staff member (or suspending the business) while the app is open: the next stamp is refused, and the staff screen replaces the camera with "Scanarea nu mai e disponibilă" and the way to go on as a customer.

## Deploy notes

- **Migration 0004 (`0004_ready_after_n_minus_one`) runs outside trading hours.** It moves in-progress cards with `stamps ≥ target − 1` to ready. A stamp, redemption or visit recorded in the ten minutes before it runs (the undo window) whose card it flips to ready can no longer be undone: the undo expects the card still `active` and answers `undo_conflict`. Run it when no shop is serving customers, or wait ten minutes after the last action before running it.

## Not built yet

- Later steps of the product: wallet passes, push notifications, Discover and business pages, customers list, stats, owner corrections after the undo window, managing several locations, account deletion, admin suspend.
- **Real SMS provider.** Only `ConsoleSmsProvider` exists (codes go to the log). A provider that delivers to Moldovan numbers must be chosen and added behind `SmsProvider` before real customers log in.
- **Hosting.** Nothing is deployed. Needed: an EU cloud host with backups for the API and database, and test builds through TestFlight and Play internal testing.
- **Same site in production.** The web session cookie is `SameSite=Lax` and `Secure`, so the web app and the API must share a registrable domain (for example `app.example.md` and `api.example.md`); on unrelated domains the browser will not send the cookie.
