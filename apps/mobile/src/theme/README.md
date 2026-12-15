# BonusGo visual direction: warm ground, one green, gold for rewards

A stamp app should feel friendly and sure of itself, like a good wallet card, not a casino of coins
and gradients. White cards sit on a warm off-white ground; one green carries the brand and every
action; gold appears only when a reward is waiting. This replaces the earlier violet "Compostor"
ticket look. Later screens extend this; they don't start a new look.

**Palette** (`tokens.ts`, light and dark, all text pairs WCAG AA, field edges at least 3:1, checked by `tokens.test.ts`)
- Ground `#F5F4EF`; cards and fields are white `surface` with large radii and no heavy borders.
  Ink `#16181D`, muted `#5E636E`, `hairline` for decorative edges only, `border` for field edges.
- One green, `primary` `#0B6E4F`: the member card, primary buttons, earned stamps. As text or a line
  on the page (active tab, text actions, focused field) use `primaryInk`, which lightens in dark mode.
- Gold `accent` `#F2B544` with `accentSoft` `#FFF1D6` means "reward ready" and nothing else
  (the banner, gold stamp dots, the till's ready chip). The wordmark's "Go" is gold too
  (`wordmarkAccent` on the page, a darker gold that keeps 3:1).
- `inverse` is the dark action beside the green ("show code", "scan next"); `danger` is only for errors
  and for leaving (the outlined sign-out button).
- `artControl` is the dark veil under a control drawn on the sign-in art (language switch, back button),
  the same in both schemes, with white on it.
- Business initials sit on a category tint (`tints`, via `theme.tintFor(category)`).
- Dark mode is the same green and gold on a near-black ground, not a neon theme. Never hard-code a
  colour; use `useTheme()`.

**Type**: Manrope (500/600/700/800), loaded before the native splash hides so no text is drawn in a
fallback face; it covers Romanian diacritics and Cyrillic. Each weight is its own family, so styles
name `fonts.*` and never set `fontWeight`. Hierarchy: `title` 28/800 with slight negative tracking,
`heading` 22/800, `body` 16/500, `bodyStrong` 16/700, `label` 14/700, `caption` 13/500. The till adds
`hero` (34, the +1 button) and `count` (64, the customer's `7/10`); their scaling is capped. Sizes
follow the user's text size. Digits people compare or type use `tabular-nums`.

**Shape**: radius `md` 14 for buttons and fields, `lg` 20 for card rows and banners, `xl` 24 for the
member card and the till's customer card, `pill` for chips. Stamp progress is round dots: filled
green, gold while a reward is ready, an empty ring otherwise (`StampHoles`); up to 10 per row, 11-20
in two even rows. Never stars or coins.

**Spacing**: 4-point scale; screens pad `xl` (20). More space above a heading than below it.

**Components** (`components/`): `Screen` (safe area + scroll, so long Russian text or big fonts
scroll and never clip), `Text`, `Button` (`primary` one per screen, `inverse` the dark action beside
it, `secondary` white with a hairline, `quiet` for text actions, `danger` white with a red edge for sign out; `size="hero"` is the till's stamp
button; optional `icon`), `TextField` (label above, error line below announced as an alert),
`SegmentedSwitch` (options may carry an icon; `stretch` shares the width; `selectedTone="primary"` for the
customer side; `onArt` over the sign-in art), `SettingsGroup` (a white rounded group of rows: icon tile,
label, value, chevron; each row one button named "label, value", at least 56 pt; `tone: 'danger'`),
`StatePage` (a staff page with nothing to scan: large round mark, centred title and sentence, actions at
the bottom), `LoginArt` and `ArtScreen` (below), `Wordmark` (`onPrimary` on the green card), `StampHoles` (`ready`, `size="large"`
and `onInk` at the till), `QrCode` (always near-black on a white tile with a 4-module quiet zone, in
both schemes), `TabIcon` and `Icon` (24 grid, 2 pt round stroke), `Notice` (a white card with a round
mark: `danger` has a red edge, `neutral` none). `SchemeOverride` pins a subtree to one scheme (the
full-screen QR is always light: the code on a white card on the green).

**My cards**: greeting and title, the green member card (wordmark, the small QR tile, the name, the
member code `482-177`), the dark "show code" button, then one ticket per business (`ShopCard`): a
round badge in the business colour (`theme.inkFor(inkColor)`, a lighter tone in dark mode), name and
category, one headline figure (stamps `6/10`, else discount `3%` or the spend, else points); a dashed
tear line with notches; a part per programme: stamp dots in the business colour with the reward as
the last slot (`StampHoles rewardSlot`), the discount levels (`DiscountBar`), the points. A waiting
stamp reward turns the ticket gold (`accentSoft`, `accent` edge); it is the one place that says so.
The tab bar is white with a raised round green button labelled "Codul meu" that opens the full-screen
QR; it is a button, not a tab, spoken as its label, and sits between the first two tabs. The active tab is `primaryInk`.
Offline (My cards' last load failed for the connection), the full-screen QR adds a "Fără internet" pill
and says the code works without internet. The full-screen QR shows the member code under the code.

**Sign-in** (`ArtScreen` + `LoginArt`): the art sits under the status bar with 32 pt rounded bottom
corners; the page scrolls under it. `LoginArt variant="customer"` is the green header (three shop fronts
in business colours, the stamp card with the gift slot, the gold card with the gift and the % badge, soft
rings); `variant="staff"` is the near-black counter with the till phone reading a code, plus the "Mod casier"
pill (`ModeBadge`). `scene="code"` and `"name"` are the smaller headers of the next two steps (the phone
with the SMS bubble; the card that will carry the name). The art is an illustration, the same in both
schemes: it draws from the fixed light and dark palettes and `inkTones.light`, is hidden from screen
readers, and scales to the width anchored at the bottom. Its height is about 38% of a tall phone and 30%
below 700 pt, and when the keyboard opens the page scrolls the field and its button into view
(`keepInView`), so on 320×568 the phone field is never under the keyboard. The wordmark and the RO | RU | EN
switch sit over the art; then the title, the Client / Casier switch (green when Client, dark when Casier),
the phone field, the button (green, or dark for staff) and the terms line (only when `EXPO_PUBLIC_TERMS_URL`
is set) or the staff hint. The code step draws six boxes over one real field (it takes typing, paste and
SMS autofill and is what is read aloud); the next box has the green edge, all six turn red on a wrong code.

**Profile**: the title, the green identity card (initial, name, phone), a `SettingsGroup` with only the
rows whose feature exists (Limba, which opens a sheet of three radio rows; Termeni și confidențialitate
when the address is set), the new-QR row with its hint, then the outlined danger "Ieși din cont". Rows for
appearance, card design, notifications, wallet, help, chat and my data come with their features.

**Rewards** (tab after the QR button): what can be used now, across every shop, in sections that show only
when they have something: *Pregătită acum* (a gold ticket per shop with a waiting stamp reward, its count
when more than one, and the dark "show code" button), *Reducerile mele* (a card in the business colour with the
percent large and its end date), *Punctele mele*, *Aproape gata* (1–2 stamps left, or a discount within a fifth
of its next level), *Primite* (one white card, a row per received reward). Nothing at all: one line in reward wording.

**The till** (staff mode): a dark header in both schemes (drawn in the dark scheme): the shop's badge,
"Mod casier", the shop and address in full (tap to change when there are several places) and Ieși. The
camera fills the rest edge to edge, always dark: white corner guides (green while a code is looked up),
the hint under them on the dark `scrim`, a failure `Notice` above the bottom bar, and the bar itself (no press motion): the torch (one switch named "Lanternă", on or off by its state) and
"Introdu codul". No access and no camera are `StatePage`s; the place choice is a list of cards with the
shop's badge. A recorded stamp or reward turns the customer's card solid green with
white text and a check in a white circle; a failure is a `danger` `Notice` whose title says whether
anything was recorded. Actions sit at the bottom in thumb reach, the harmless one ("scan next", dark)
where the +1 was. No authored motion: it is used a hundred times a day.
Each till step splits in two: what to read scrolls, what to tap stays at the bottom. The bill step
keeps the typed amount (green-edged box), the `BillKeypad` and the one confirm ("Înregistrează · 436,50 MDL",
the amount to collect) together in that footer; below 700 pt of height the keys drop to 44 pt and the
confirm to default size so all three fit a 320×568 phone. A recorded purchase puts "De încasat" in the green card.

**Rules for later screens**
- Never use `numberOfLines` on user-facing copy; let rows wrap. Russian runs about 20% longer.
  The staff header wraps a long shop name and address too; the camera keeps at least 320 pt and the page scrolls.
- Touch targets at least 44 pt (`touchTarget`). Every control has a role and a label.
- Press feedback is instant: darker fill and scale 0.97. Add other motion only through the `animate-expo` skill.
- No gradients, glass, emoji icons or coin/trophy imagery. Copy is plain and short.
