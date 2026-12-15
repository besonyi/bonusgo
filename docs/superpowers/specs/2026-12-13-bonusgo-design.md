# BonusGo: loyalty app for Moldovan local businesses, design

Date: 2026-12-13 · Status: approved by the owner, 2026-12-14. Revised 2026-12-15 with the reward sandbox (§6.3), at the owner's request; the revision awaits the owner's read-through.

## 1. Intent and why

A loyalty app for **local service businesses in Moldova**: coffee shops, barbershops, beauty and nail salons, car washes and similar. The existing local option, UDS, is used mostly by shops and restaurants. Service businesses still use paper punch cards or have no loyalty programme.

- **A reward sandbox** *(owner decided, 2026-12-15)*: each business chooses how it rewards customers and sets its own numbers and reward names. It can run stamps ("10 coffees → 1 free"), a discount card ("spend 1 000 MDL → 3% off from then on") and points (a share of each bill comes back to spend later). See §6.3. The first build had stamps only, like StampMe.
- **Experience like UDS:** customers install one app with one account. In it they see every participating business, all their cards and their progress, and they can discover new businesses.
- **One personal card with a QR code per customer**, stored in Apple Wallet or Google Wallet, so a customer can show it at the till without opening the app.

**Business model:** free for businesses at first, to win them over. A monthly subscription comes later and is **not part of this build**.

**Success for the first version:** a real set of local businesses in one city uses it daily, and their customers come back to collect rewards.

## 2. Goals

1. Customer mobile app (iPhone and Android, in the App Store and Google Play) with phone-number sign-up. The same app has a **staff mode** for scanning and stamping (see §6.4).
2. One QR membership card per customer, which customers can add to Apple Wallet and Google Wallet and which also shows in the app.
3. Reward programmes for each business (stamps, discount card, points; §6.3), earned by scanning the customer's QR code at the business.
4. Discovery: browse and search businesses by category and city, with a map, a business profile and the reward on offer.
5. Business web dashboard that works on a phone, tablet or computer: profile setup, reward programme setup, staff, basic stats, and a fallback scan page for a shop tablet or computer.
6. Platform admin (the owner of this product): approve businesses, see the platform's numbers, block abuse.
7. Romanian, Russian and English throughout, in the customer app, the dashboard, the SMS texts and the wallet cards. *(English added by the owner, 2026-12-15.)*

## 3. Non-goals for this version

- Billing and subscriptions (added later; see §8).
- Appointment booking, even though barbers and salons would benefit (a candidate for later).
- Reward rules written as free text that the app cannot count. Every programme is one of the three kinds in §6.3, with free values.
- Points that work across businesses, turn into cash or are bought with money. Points are earned and spent at the business that gave them.
- Replacing the cash register. The discount and the points used must also appear on the shop's own fiscal receipt; the app only tells staff what to charge.
- Referral and invite-a-friend rewards.
- In-app payments of any kind.
- A separate staff mobile app. Staff scan in a staff mode inside the customer app, and can fall back to the web dashboard.
- Integration with point-of-sale systems.

## 4. Anti-goals (failure even if it technically works)

- **Copying UDS's look, name or branding.** The layout *pattern* is the reference (see §6.1). The visual identity is our own.
- **Becoming a multi-level or referral scheme** like UDS's.
- **Slow for staff at the till.** Giving a stamp must take a scan and one tap. Staff type a bill amount only at a business that runs a discount card or points, and then it is one number and one tap.
- **A rule the customer can't understand at a glance.** The sandbox gives owners freedom, but every shop card must still say in one line what the customer gets and how far away it is.
- **Customers needing a separate app or card per business.**
- **Easy fraud by staff** with no trace of who stamped what.

## 5. Constraints

- **Wording** *(owner decided, 2026-12-15)*: BonusGo is about bonuses and rewards, not about stamps. Customer-facing text speaks of *recompense* / *награды* / *rewards* and *bonusuri* / *бонусы* / *bonuses*, for example "Prima recompensă te așteaptă". The word *ștampilă* / *штамп* / *stamp* appears only where it names the stamp programme itself: the stamp grid, giving a stamp in staff mode, and the stamp programme in the dashboard.
- **Market:** Moldova. Languages Romanian (default), Russian and English *(English added by the owner, 2026-12-15)*, chosen per device and switchable in settings. A device set to any other language starts in Romanian. Phone numbers use +373, but the format must not be hard-coded.
- **Platforms:** iOS and Android app built with React Native and Expo *(owner decided)*, used by customers and, in staff mode, by staff with the phone's native camera. Two websites on the same API *(owner decided, 2026-12-15)*: the business dashboard (e.g. `business.bonusgo.md`, with a camera scan page as a fallback) and the admin panel (e.g. `admin.bonusgo.md`). They are separate sites with separate sign-in rules, sharing the API, the design and the three languages.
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

1. **My cards** (home). The customer's personal QR code sits at the top, with a button to show it full screen and an "Add to Apple Wallet / Google Wallet" button. **Card designs** *(owner decided, 2026-12-15)*: the customer picks the design of their member card from a set of six (Clasic, Noapte, Cafea, Chișinău, Vară, Minimal) in Profile → "Designul cardului". The choice changes the card in the app and the Apple Wallet and Google Wallet passes together. On the passes a design is only what they allow: colours plus a strip image (Apple) or a background colour plus a hero image (Google). Every design keeps text readable (4.5:1). Below it is a stack of shop cards, one per business the customer has visited. Shop cards are closed by default to one compact row (name, one figure, one progress line) and open in place on a tap; a card with a reward ready stays open *(owner decided, 2026-12-15)*. Every shop card has the same shape and shows the customer's progress in each programme that business runs: a grid of stamp slots, a progress bar towards the next discount level, a points balance. Cards with a reward ready come first and are highlighted in gold.
2. **Discover.** A grid of category tiles (Coffee, Restaurants, Barber, Beauty, Auto, Shops, Fitness, Health, Other; the platform admin edits the list), a list and map toggle, search, a city filter (Chișinău first) and a filter by reward kind (stamps, discounts, points). Tapping a tile opens that category's list. Each entry shows the logo, name, category, distance if location is allowed, and one short label per programme ("10 stamps: free coffee", "3–10% discount", "5% in points").
3. **Rewards.** Everything the customer can use now, in one place: rewards ready to collect, discount cards earned (with the date they end, if any), points balances per business, rewards that are close, and rewards already received.
4. **Profile.** Name, phone, language, notification settings, privacy policy, delete account.

**Business page:** the cover photo and logo the business uploads, its description, address with a map, opening hours, phone, social links, its **hot offers** ("Oferte acum", see below), and what the business offers, one line per programme ("The tenth coffee is free", "5% back in points"). If the customer already has a shop card, it shows their progress and recent history.

**Getting a business's shop card:** happens automatically on the first stamp or recorded purchase. There's no "join" step, though a customer can also save or favourite a business from Discover.

**Notifications** (push, and the wallet pass updates too): a stamp was added, a purchase was recorded, a reward is ready, a discount level was reached, a reward was redeemed, a discount is about to end, and a new hot offer at a business where the customer has a card (at most one per business per week; customers can turn offer notifications off in settings).

**Hot offers** *(owner decided, 2026-12-15)*: announcements a business writes about what it has on now, such as "Cappuccino + croissant 45 MDL until Sunday". An offer has an optional photo, a title (up to 40 characters), a short text (up to 140), an optional price and old price in MDL, and the dates it runs. The app shows offers but does not apply them: the cashier gives the price as they do today, so an offer needs nothing from staff mode. A business has at most 5 offers running at once. Customers see offers on the business page, in an "Oferte acum" row and filter on Discover, as a small "1 ofertă nouă" tag on that business's shop card, and as a push notification if they have a card there. Offers end on their own at the end date.

**What the customer sees at the till:** while the QR code is on screen the app checks for news every few seconds. A new stamp presses into its slot; a recorded purchase shows the bill, the discount taken off, the amount to pay and the new progress. Completing a stamp card or reaching a discount level plays a short full-screen celebration, once.

Rough home screen (the first build; the designed look is in §9):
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
- **Member code** *(owner decided, 2026-12-15)*: each customer also has a six-digit code written `482-177`, shown under the QR in the app, on the member card and on the wallet passes. Staff type it when the QR won't scan (a cracked screen, low brightness, a camera that won't focus), and the customer can say it aloud instead of their phone number.
  - The code is unique among active customers and is random, never derived from the phone number or the QR token. Codes that look easy (`000-000`, `123-456`, one digit repeated) are not issued *(builder's call)*.
  - Regenerating the QR also gives a new code, and the old one stops working.
  - Six digits allow about a million codes, enough for Moldova. If active customers ever pass about 300 000, codes grow to eight digits for new customers *(builder's call)*.
  - A six-digit code can be guessed, unlike the QR token. So typing a code only finds the customer: the screen shows the first name and last initial, and staff confirm before anything is recorded. Code lookups share the phone-lookup limit of 30 per staff member per hour, and every lookup is logged *(builder's call)*.

### 6.3 Reward programmes (business side)

*(Owner decided, 2026-12-15. Lines marked "builder's call" are defaults the owner has not yet confirmed.)*

A business runs **programmes**. There are three kinds. The owner switches on the ones they want, **at most one of each kind at the same time**, and sets every number and reward name. Each kind is a fixed rule with free values, so the app can count progress and show it.

**Stamps.** A set number of visits earns a reward. **The Nth visit is the reward** *(owner decided, 2026-12-15)*: with N = 10, the customer pays for 9 coffees, collects 9 stamps, and the 10th coffee is free. The card has N slots and the last one is the reward; it is ready after N − 1 stamps and is used on the next visit, which earns no stamp of its own. Every screen says it the same way: "A 10-a cafea gratuită" / "10-й кофе бесплатно". The owner sets:
- the name of the stamp ("coffee", "wash", "visit")
- the visit that is free, N (2–20), shown on the dashboard as a sentence: "Clientul plătește 9 cafele, a 10-a e gratuită."
- **what earns a stamp** *(owner decided, 2026-12-15)*: each visit, or each item bought. With "each item", staff set the number of stamps with − / + (1 to 5 per scan, the existing limit); with "each visit", it is one stamp and the − / + is only for corrections.
- the reward text in Romanian and Russian, and optionally English (anything: a free item, 50% off one visit, a gift). Where the English text is empty, English-speaking customers see the Romanian one. *(Builder's call.)*
- an optional welcome bonus (stamps given on the first visit, 0–2)

Changing N affects new stamp cards only. Cards already in progress keep their old target until redeemed.

**Discount card.** A customer's total spend at the business unlocks a percentage discount on later purchases there. The owner sets:
- one or more **discount levels**, each a total spend and the discount it unlocks ("1 000 MDL → 3%", "5 000 MDL → 5%", "10 000 MDL → 10%"), up to 5 levels, discount 1–50% *(builder's call on the limits)*
- how long an earned discount lasts: forever, or a number of months after the customer's last purchase

Once earned, the discount applies automatically to every later purchase *(builder's call)*. Total spend counts bill amounts before the discount *(builder's call)*. If the owner changes the levels, every customer's discount is worked out again from their total spend, so nobody loses the spend they have built up.

**Points.** A share of each purchase comes back to the customer as points, which they spend at that business like money. The owner sets:
- the share of the bill that comes back (1–20%) *(builder's call on the limits)*

One point is worth one leu at that business *(builder's call)*. Points are whole numbers, rounded down. They are earned on the money actually paid, after any discount and after points used *(builder's call)*. Points do not expire in this version.

**Switching a programme off:** customers stop earning in it. What they have already earned (a ready reward, an earned discount, a points balance) stays usable until used or, for a discount, until it ends *(builder's call)*.

**Flow at the business:**
1. Staff sign in as *Casier* and the app opens on the scanner (or the dashboard's scan page as a fallback) and scan the customer's QR (from the wallet or the app). If the scan fails, staff type the customer's member code (§6.2), or look the customer up by phone number.
2. The screen shows the customer's first name and their progress in each programme the business runs, and whether a reward is ready.
3. **Stamps:** staff tap **+1**, or pick +2…+5 for several items in one purchase (maximum 5 per scan), then confirm.
4. **Discount card or points:** staff type the **bill amount**. The screen shows the discount taken off and the amount to collect, then staff confirm. This records a **purchase**. If the customer wants to pay with points, staff tap that and the screen takes them off the amount to collect (up to the balance and up to the bill).
5. At a business that runs stamps together with a spend-based programme, one confirmation gives the stamp and records the purchase.
6. When a stamp card is full, the screen shows **Reward ready**, and staff tap **Redeem** when they hand it over. Stamps beyond the target carry over to the next card.

The amount is whatever staff type; there is no link to the cash register (§3). The discount and points used must also be entered on the shop's own receipt.

**Anti-abuse rules:**
- After a stamping or a recorded purchase, the same customer can't be stamped or recorded again at the same business for a short window (default 2 minutes). This stops accidental double scans.
- Every stamp, purchase, points payment and redemption records the staff member, the business and the time.
- A single purchase can't be above a ceiling the owner sets (default 10 000 MDL) *(builder's call)*. This limits the damage of a typing mistake or of staff inflating a friend's total.
- Staff can undo their own last action for 10 minutes. After that, only the owner can correct it, and corrections are logged. Undoing a purchase takes back the spend, the points earned and any level it unlocked.
- The owner sees per-staff counts and totals so unusual activity stands out.

**Expiry:** stamps and points do not expire in this version. An earned discount ends only if the owner chose a period.

**To check before launch** *(open, for the owner)*: whether points that work like money at a shop, and discounts recorded outside the cash register, raise any tax or consumer-law duty in Moldova for the businesses or for the platform.

### 6.4 Business web dashboard

**A website** *(owner decided, 2026-12-15)*: its own address, signed in with phone and SMS code like the app. It shows only the owner's own business. Every page works at phone width as well as on a computer, because many owners will open it on their phone; desktop adds room, not features. The sign-up form is also reachable from the public site ("For businesses") without an account.

**Sign-up:** a business registers itself (business name, category, city, owner name, phone, email) and its status is *pending*. The platform admin approves it before it appears in Discover or can stamp.

**Roles:**
- **Owner:** everything, including managing staff and the reward programmes.
- **Staff:** scan, stamp, record a purchase, redeem and look up customers (by QR, member code or phone) only.

*(Builder's call)* **There is one account per person, identified by phone number, and roles attach to it.** The same person can be a customer and also owner or staff at one or more businesses. Owners and staff log in to the dashboard and the app with their phone number and an SMS code, the same identity as the customer app. Staff are invited by phone number, and the invite is accepted on first login. **Staff can't stamp, record a purchase for or redeem their own customer card** at a business where they work.

**Staff mode in the app** *(owner decided, 2026-12-14; sign-in changed 2026-12-15)*: staff enter staff mode from the main sign-in page. The sign-in page has a **Client / Casier** switch; staff choose *Casier* and sign in with their phone number and SMS code, the same way as customers. The phone number must have an owner or staff role at an approved business; if it has none, the app says so and offers to continue as a customer. After the code, the app opens straight on the camera scanner. It runs the flow in §6.3: scan, stamp, record a purchase, redeem, undo, and lookup by member code or phone number. A person with roles at several businesses picks the business (and location) after the code; the phone remembers it, and the staff header changes it. *Ieși* in the staff header signs out to the sign-in page. The customer app has no staff entry: no Scan tab and no staff switch in Profile or Settings. Everything else on the business side stays in the web dashboard.

**Pages:**
- **Scan:** a fallback for a shop tablet or computer, with a big camera view. The app's staff mode is the main way to stamp.
- **Profile:** logo (shown round, as the business's avatar), cover photo (16:9), description, address with a map pin, opening hours, phone, social links, category. Uploads are cropped in the browser and checked for size and type.
- **Offers:** create, edit, schedule and end hot offers, with a preview of the offer card as customers see it and a status for each (running, scheduled, ended). The limit of 5 running offers and the one-notification-per-week rule are shown on the page.
- **Reward programmes:** one block per kind (stamps, discount card, points), each with an on/off switch and the values in §6.3, and a live preview of the shop card as the customer sees it.
- **Card colour:** the owner picks the business's ink colour from a fixed set. It colours the shop card and the stamp marks; the picture on a stamp mark comes from the category. Until the owner picks, the category's default colour is used.
- **Customers:** a list with name, stamps, total spend, discount level, points, rewards redeemed, last visit, and search by name or phone.
- **Stats:** customers in total, new this week or month, stamps given, purchases recorded and their total, discounts given, points given and spent, rewards redeemed, returning customers, and per-staff activity.
- **Staff:** invite, remove, change role.

**Multiple locations:** one business can have several addresses. They share the same programmes, and each stamp and purchase records which location it happened at.

### 6.5 Platform admin

For the product owner's team only, in a web **admin panel** *(owner decided, 2026-12-15)*. It is a separate website from the business dashboard, so a bug or a stolen owner account there cannot reach it. Sign-in is phone and SMS code **plus a second factor** (an authenticator app), and only accounts the team adds can sign in; every look-up of a full phone number and every suspend, delete or take-down is logged with who did it. Desktop first.

- **Overview:** platform-wide counts (businesses, customers, stamps and purchases per day, SMS spend against the daily cap) and what needs attention: businesses waiting for approval, moderation items, open support chats.
- **Users:** find a customer by name or phone, see their cards and recent events, suspend the account, export their data, delete the account.
- **Businesses:** pending, approved and suspended; approve or reject a sign-up with a reason; suspend an approved business.
- **Moderation:** one queue for business sign-ups, hot offers, logo and cover photos, description changes and customer reports about a business. Sign-ups wait for approval; offers and photos go live at once and are reviewed afterwards, and can be taken down with a reason sent to the owner; reports always land in the queue.
- **Support:** one inbox for chats from customers (app: Profile › *Scrie-ne*) and from business owners (dashboard: *Ajutor*). New messages appear without reloading in the admin inbox, the dashboard's Help page and the app, and the app gets a push notification for a reply. Each chat has a status (open, waiting, resolved), can be assigned to a teammate, and shows who is writing: the customer's cards and last visits, or the business and its status. Saved replies for common questions.
- **Settings:** edit the Discover categories and the cities.

There's a `plan` field on each business (`free` for everyone now) so billing can be added later without changing the data model.

## 7. Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| **A. One cross-platform app from one codebase, plus a web dashboard and one backend** | Real App Store and Play presence. Store fees and review on each update. One language across the app, dashboard and server. | **Chosen** |
| B. Installable web app for customers plus the dashboard | Cheapest and no store review, but not in the stores, feels less like a real app, and has weaker trust and discovery. Conflicts with "it should be an app like UDS". | Rejected (possibly a quick pilot) |
| C. No-code app builder | Fast first screens, but wallet passes and stamp rules fit poorly, and it locks you into their platform and pricing. | Rejected |

**Owner decided:** a store app (approach A) built with React Native and Expo, staff scanning inside that app as a staff mode, free for businesses at first, a UDS-like app structure, one QR card in Apple and Google Wallet. First stamp logic like StampMe; from 2026-12-15 the reward sandbox in §6.3 (stamps, discount card with levels, points, one of each per business, bill amounts typed by staff, one shop card per business) and the wider category list in §6.1.

**Builder's calls already stated to the owner:** phone and SMS login, a business web dashboard instead of a separate staff app, staff scanning the customer's QR, no appointment booking, the SMS provider behind a swappable interface, production hosted in the cloud with backups (home server for development and test only).

## 8. Later (designed for, not built)

- Monthly subscription billing for businesses (the `plan` field exists).
- Appointment booking for barbers and salons.
- Birthday rewards (birthday is collected at sign-up).
- Several programmes of the same kind per business, stamp and points expiry, campaigns and push offers to a business's customers.
- A link to cash register systems, so the bill amount does not have to be typed.
- An English UI.

## 9. Left to the builder

- Specific frameworks and libraries, apart from the app, which is React Native with Expo. The direction is TypeScript throughout: a plain web framework (not Expo's web output) for the dashboard and admin, Postgres for data.
- API design, data schema details, the authentication token scheme.
- Map provider, the SMS provider for launch, the push service.
- Visual design system. *(Owner decided, 2026-12-14.)* The look is the owner's "Version 1 · Colourful" mock-up (green and gold, Manrope) raised to the "Level 2 · Rich" prototype: richer surfaces, motion and bold flat illustration on every customer screen, with staff screens kept fast and plain. The mock-ups for every screen are on the design canvas "BonusGo fancy look prototype", page "Level 2 · All screens". It keeps the UDS-like layout pattern, not UDS's look.
- Hosting provider and the deploy setup.
- Test strategy.

## 10. Open, for the owner

- Product name: **BonusGo** is the working name, taken from the repository name. Logo still open.
- The first city and the first pilot businesses (assumed Chișinău).
- The builder's calls in §6.3 (automatic discount, one point = one leu, what spend and points are counted on, the limits, what happens when a programme is switched off).
- The legal check at the end of §6.3.
- Whether the reward sandbox is built before the pilot (§11 step 2) or after it.

## 11. Build order

The stamping loop was built first. The owner then chose the look and the reward sandbox, which come next.

1. **Stamping loop.** Phone login with the SMS limits in §5, the customer's QR card in the app, staff mode with Scan, stamp, redeem and undo, the stamp card setup, business sign-up and admin approval in their simplest form, Romanian and Russian. *(Built, 2026-12-14.)*
2. **The designed look and the reward sandbox.** The Level 2 look on the screens that exist, then the discount card and points programmes: purchases with a bill amount, discount levels, points earning and paying, the programme setup in the dashboard, the shop card with its different insides, the Rewards tab. *(Builder's proposal for where this goes; the owner can move it after the pilot instead.)*
3. **Wallet passes.** Apple Wallet and Google Wallet, including automatic updates. This step waits for the accounts in §5.
4. **Pilot.** Two or three real businesses use it daily through test builds (TestFlight and Play internal testing). Fix what slows staff down at the till.
5. **Rest of the dashboard.** Full business profile, customers, stats, staff management, multiple locations.
6. **Discover.** Category tiles, search, city and reward-kind filters, map, business page, push notifications.
7. **Store release.** Privacy policy, account deletion, seeded content and a review login, then App Store and Google Play submission.
