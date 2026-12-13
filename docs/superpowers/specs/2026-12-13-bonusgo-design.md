# BonusGo: loyalty stamp app for Moldovan local services, design

Date: 2026-12-13 · Status: approved by the owner, 2026-12-14

## 1. Intent and why

A loyalty app for **local service businesses in Moldova**: coffee shops, barbershops, beauty and nail salons, car washes and similar. The existing local option, UDS, is used mostly by shops and restaurants. Service businesses still use paper punch cards or have no loyalty programme.

- **Reward logic like StampMe:** a business runs a stamp card such as "10 coffees → 1 free" or "5 haircuts → 50% off". Each visit earns a stamp, and a full card earns the reward.
- **Experience like UDS:** customers install one app with one account. In it they see every participating business, all their cards and their progress, and they can discover new businesses.
- **One personal card with a QR code per customer**, stored in Apple Wallet or Google Wallet, so a customer can show it at the till without opening the app.

**Business model:** free for businesses at first, to win them over. A monthly subscription comes later and is **not part of this build**.

**Success for the first version:** a real set of local businesses in one city uses it daily, and their customers come back to collect stamps.

## 2. Goals

1. Customer mobile app (iPhone and Android, in the App Store and Google Play) with phone-number sign-up. The same app has a **staff mode** for scanning and stamping (see §6.4).
2. One QR membership card per customer, which customers can add to Apple Wallet and Google Wallet and which also shows in the app.
3. Stamp cards for each business, collected by scanning the customer's QR code at the business.
4. Discovery: browse and search businesses by category and city, with a map, a business profile and the reward on offer.
5. Business web dashboard that works on a phone, tablet or computer: profile setup, stamp card setup, staff, basic stats, and a fallback scan page for a shop tablet or computer.
6. Platform admin (the owner of this product): approve businesses, see the platform's numbers, block abuse.
7. Romanian and Russian throughout, in the customer app, the dashboard and the wallet cards.

## 3. Non-goals for this version

- Billing and subscriptions (added later; see §8).
- Appointment booking, even though barbers and salons would benefit (a candidate for later).
- Cashback points, percentage discounts on the bill and entering purchase amounts. Rewards are stamp-based only.
- Referral and invite-a-friend rewards.
- In-app payments of any kind.
- A separate staff mobile app. Staff scan in a staff mode inside the customer app, and can fall back to the web dashboard.
- Integration with point-of-sale systems.

## 4. Anti-goals (failure even if it technically works)

- **Copying UDS's look, name or branding.** The layout *pattern* is the reference (see §6.1). The visual identity is our own.
- **Becoming a multi-level or referral scheme** like UDS's.
- **Slow for staff at the till.** Stamping must take a scan and one tap. If a busy barista has to type, it fails.
- **Customers needing a separate app or card per business.**
- **Easy fraud by staff** with no trace of who stamped what.

## 5. Constraints

- **Market:** Moldova. Languages Romanian (default) and Russian, chosen per device and switchable in settings. Phone numbers use +373, but the format must not be hard-coded.
- **Platforms:** iOS and Android app built with React Native and Expo *(owner decided)*, used by customers and, in staff mode, by staff with the phone's native camera. Business dashboard in a browser, with a camera scan page as a fallback.
- **Accounts and costs:** an Apple Developer Program membership ($99/year) is needed for the App Store and for signing Apple Wallet passes. Google Play costs $25 once. Google Wallet needs a Google Pay & Wallet Console issuer account. SMS login codes cost money per message, so the SMS provider must sit behind an interface that can be swapped for a local Moldovan provider.
- **Accounts with lead time (start now):** an Apple Developer account in a company's name needs a D-U-N-S number, and the Google Wallet issuer account needs Google's approval. Each can take weeks, and wallet passes and store release are blocked until they exist. The owner applies for both, plus Google Play, before the build starts.
- **SMS abuse limits (in the first version):** phone sign-up attracts bots that trigger paid messages. *(Builder's defaults, adjustable in config.)*
  - Codes are sent only to an allow-list of country prefixes, +373 at launch.
  - At most 3 codes per phone number in 10 minutes and 5 per day, with separate limits per device and per IP address.
  - A code expires after 5 minutes and after 5 wrong attempts.
  - A daily spending cap on SMS. When it is reached, new code requests are refused with a clear message and the platform admin is alerted. People already logged in are not affected.
  - Sessions are long-lived, so a returning user rarely needs a new code.
- **Hosting:** the production server must be reachable from the public internet and must have backups. The owner's home server can host development and test environments, but **not** production, because it has no backups and is reachable only inside the owner's private network.
- **Data location** *(builder's call)*: host in an EU region. Moldova's data law follows the GDPR model, and an EU host keeps transfers simple.
- **Legal:** follow Moldova's personal data protection law (privacy policy, consent at sign-up). The app must let customers delete their account from inside it, which Apple and Google both require.
- **App Store review:** the app needs real content when it is reviewed, so seed at least one real or demo business, plus a review login.

## 6. The product

### 6.1 Customer app

**Sign-up and login:** phone number, then an SMS code. After that, first name (required) and optional birthday, which leaves room for birthday rewards later. Pick a language on first launch.

**Main tabs** (a UDS-like structure):

1. **My cards** (home). The customer's personal QR code sits at the top, with a button to show it full screen and an "Add to Apple Wallet / Google Wallet" button. Below it is a list of the stamp cards they have, each with the business logo, a progress dots or circles view (6/10) and the reward text. Cards with a reward ready come first and are highlighted.
2. **Discover.** Category chips (Coffee, Barber, Beauty/Nails, Car wash, Other), a list and map toggle, search, and a city filter (Chișinău first). Each entry shows the logo, name, category, distance if location is allowed, and the reward headline.
3. **Profile.** Name, phone, language, notification settings, privacy policy, delete account.

**Business page:** cover photo, logo, description, address with a map, opening hours, phone, social links, and the stamp card offer ("Collect 10 stamps → free coffee"). If the customer already has a card, it shows their progress and recent stamp history.

**Joining a business's card:** happens automatically on the first stamp. There's no "join" step, though a customer can also save or favourite a business from Discover.

**Notifications** (push, and the wallet pass updates too): a stamp was added, a reward is ready, a reward was redeemed.

Rough home screen:
```
┌─────────────────────────────┐
│  Cardurile mele        [QR] │
│  ┌───────────────────────┐  │
│  │  ▓▓ QR ▓▓  Ion P.     │  │
│  │  [ Add to Wallet ]    │  │
│  └───────────────────────┘  │
│ ☕ Cafeneaua X  ●●●●●●○○○○  │
│    6/10 · free coffee       │
│ ✂ Barber Y     ●●●●● READY │
├─────────────────────────────┤
│ [My cards] [Discover] [Me]  │
└─────────────────────────────┘
```

### 6.2 Membership card and QR

- Each customer has **one** membership ID, encoded in the QR code, that works at every business.
- The QR content is an opaque, unguessable token, never the phone number or an internal sequential ID. The customer can regenerate it from the app (for example if a screenshot leaked). Regenerating invalidates the old token and updates the wallet passes.
- **Apple Wallet pass** (store card style) and **Google Wallet pass** (loyalty or generic) show the product logo, the customer's first name, the QR code, and a summary line such as "3 rewards ready" or "5 active cards". The passes update automatically when stamps change, through Apple's pass update service and the Google Wallet API.
- The same QR is always visible in the app, so the wallet is optional.

### 6.3 Stamp cards (business side)

**V1 rule: one active stamp card per business.** The business owner sets:
- the name of the stamp ("coffee", "wash", "visit")
- the number of stamps needed (2–20)
- the reward text in Romanian and Russian
- an optional welcome bonus (stamps given on the first visit, 0–2)

Changing the number of stamps needed affects new cards only. Cards already in progress keep their old target until redeemed.

**Stamping flow at the business:**
1. Staff open the app's **Scan** tab (or the dashboard's scan page as a fallback) and scan the customer's QR (from the wallet or the app). Staff can also look up a customer by phone number if the scan fails.
2. The screen shows the customer's first name, current progress, and whether a reward is ready.
3. Staff tap **+1**, or pick +2…+5 for several items in one purchase (maximum 5 per scan), then confirm.
4. When the card is full, the screen shows **Reward ready**, and staff tap **Redeem** when they hand it over. Stamps beyond the target carry over to the next card.

**Anti-abuse rules:**
- After a stamping, the same customer can't be stamped again at the same business for a short window (default 2 minutes). This stops accidental double scans.
- Every stamp and every redemption records the staff member, the business and the time.
- Staff can undo their own last action for 10 minutes. After that, only the owner can correct it, and corrections are logged.
- The owner sees per-staff counts so unusual activity stands out.

**Expiry:** no stamp expiry in v1.

### 6.4 Business web dashboard

**Sign-up:** a business registers itself (business name, category, city, owner name, phone, email) and its status is *pending*. The platform admin approves it before it appears in Discover or can stamp.

**Roles:**
- **Owner:** everything, including managing staff and the stamp card.
- **Staff:** Scan/stamp/redeem and look up customers only.

*(Builder's call)* **There is one account per person, identified by phone number, and roles attach to it.** The same person can be a customer and also owner or staff at one or more businesses. Owners and staff log in to the dashboard and the app with their phone number and an SMS code, the same identity as the customer app. Staff are invited by phone number, and the invite is accepted on first login. **Staff can't stamp or redeem their own customer card** at a business where they work.

**Staff mode in the app** *(owner decided, 2026-12-14)*: anyone with an owner or staff role at an approved business gets a **Scan** tab in the mobile app. It uses the native camera and runs the stamping flow in §6.3: scan, stamp, redeem, undo, and phone-number lookup. A person with roles at several businesses picks the business (and location) once, and the app remembers it. Everything else on the business side stays in the web dashboard.

**Pages:**
- **Scan:** a fallback for a shop tablet or computer, with a big camera view. The app's Scan tab is the main way to stamp.
- **Profile:** logo, cover photo, description, address with a map pin, opening hours, phone, social links, category.
- **Stamp card:** the setup described in §6.3.
- **Customers:** a list with name, stamps, rewards redeemed, last visit, and search by name or phone.
- **Stats:** customers in total, new this week or month, stamps given, rewards redeemed, returning customers, and per-staff activity.
- **Staff:** invite, remove, change role.

**Multiple locations:** one business can have several addresses. They share one stamp card, and each stamp records which location it was given at.

### 6.5 Platform admin

For the product owner only:
- approve or reject businesses
- suspend a business or customer
- see platform-wide counts (businesses, customers, stamps per day)
- edit categories and cities

There's a `plan` field on each business (`free` for everyone now) so billing can be added later without changing the data model.

## 7. Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| **A. One cross-platform app from one codebase, plus a web dashboard and one backend** | Real App Store and Play presence. Store fees and review on each update. One language across the app, dashboard and server. | **Chosen** |
| B. Installable web app for customers plus the dashboard | Cheapest and no store review, but not in the stores, feels less like a real app, and has weaker trust and discovery. Conflicts with "it should be an app like UDS". | Rejected (possibly a quick pilot) |
| C. No-code app builder | Fast first screens, but wallet passes and stamp rules fit poorly, and it locks you into their platform and pricing. | Rejected |

**Owner decided:** a store app (approach A) built with React Native and Expo, staff scanning inside that app as a staff mode, free for businesses at first, stamp logic like StampMe, a UDS-like app structure, one QR card in Apple and Google Wallet, and these categories: coffee, barber, beauty/nails, car wash and others.

**Builder's calls already stated to the owner:** phone and SMS login, a business web dashboard instead of a separate staff app, staff scanning the customer's QR, no appointment booking, the SMS provider behind a swappable interface, production hosted in the cloud with backups (home server for development and test only).

## 8. Later (designed for, not built)

- Monthly subscription billing for businesses (the `plan` field exists).
- Appointment booking for barbers and salons.
- Birthday rewards (birthday is collected at sign-up).
- Several stamp cards per business, stamp expiry, campaigns and push offers to a business's customers.
- An English UI.

## 9. Left to the builder

- Specific frameworks and libraries, apart from the app, which is React Native with Expo. The direction is TypeScript throughout: a plain web framework (not Expo's web output) for the dashboard and admin, Postgres for data.
- API design, data schema details, the authentication token scheme.
- Map provider, the SMS provider for launch, the push service.
- Visual design system (colours, typography). It should be clean and modern with the UDS-like layout pattern, not UDS's look.
- Hosting provider and the deploy setup.
- Test strategy.

## 10. Open, for the owner

- Product name: **BonusGo** is the working name, taken from the repository name. Logo still open.
- The first city and the first pilot businesses (assumed Chișinău).

## 11. Build order

The stamping loop is built and tried with real businesses before anything else.

1. **Stamping loop.** Phone login with the SMS limits in §5, the customer's QR card in the app, staff mode with Scan, stamp, redeem and undo, the stamp card setup, business sign-up and admin approval in their simplest form, Romanian and Russian.
2. **Wallet passes.** Apple Wallet and Google Wallet, including automatic updates. This step waits for the accounts in §5.
3. **Pilot.** Two or three real businesses use it daily through test builds (TestFlight and Play internal testing). Fix what slows staff down at the till.
4. **Rest of the dashboard.** Full business profile, customers, stats, staff management, multiple locations.
5. **Discover.** Categories, search, city filter, map, business page, push notifications.
6. **Store release.** Privacy policy, account deletion, seeded content and a review login, then App Store and Google Play submission.
