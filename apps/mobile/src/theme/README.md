# BonusGo visual direction: "Compostor"

A stamp app should feel like the thing it replaces, a paper ticket punched at the counter, not a
casino of coins and gradients. The world is a validated ticket: calm paper, one ink, punched holes.
Later screens extend this; they don't start a new look.

**Palette** (`tokens.ts`, light and dark, all text pairs WCAG AA, field edges at least 3:1)
- Ground is ticket paper (`#F4F2ED`, a warm grey, not cream); cards and fields sit on white `surface`.
- One ink: stamp-pad violet `primary` (`#4E2A9A` light, `#B9A3F5` dark). It marks actions, selection
  and earned stamps, nothing decorative. No second accent; `danger` is only for errors.
- Dark mode is the same ticket under low light, not a neon theme. Never hard-code a colour; use `useTheme()`.

**Type**: the system face (SF / Roboto). It renders Romanian diacritics and Cyrillic well, costs
nothing to load, and respects the user's text size. Hierarchy comes from size and weight
(`title` 28/700, `heading` 22/700, `body` 17, `label` 15/600, `caption` 14). The till adds `hero`
(34, the +1 button) and `count` (64, the customer's `7/10`), read at arm's length; their scaling
is capped. Digits that people compare or type (codes, stamp counts) use `tabular-nums`.

**Shape**: radius `md` 12 for fields, buttons and card rows, `lg` for the QR pass, `pill` for
switches and chips. The signature is the **punched hole**: a filled `primary` circle (wordmark dot,
the six code dots, `StampHoles`). Stamp progress is holes, empty outline then filled, never stars
or coins; up to 10 per row, 11-20 in two even rows.

**Spacing**: 4-point scale; screens pad `xl` (24) and stack sections with `xl`. More space above a
heading than below it.

**Components** (`components/`): `Screen` (safe area + scroll, so long Russian text or big fonts
scroll and never clip), `Text`, `Button` (`primary` one per screen,
`secondary` outlined beside it, `quiet` for text actions; `size="hero"` is the till's stamp button),
`TextField` (label above, error line below announced as an alert), `SegmentedSwitch`, `Wordmark`,
`StampHoles` (`size="large"` and `onInk` at the till), `QrCode` (always near-black on a white tile
with a 4-module quiet zone, in both schemes), `TabIcon` and `Icon` (24 grid, round caps), `Notice`
(a bordered box with a punched mark: `danger` for failures, `neutral` for things to know). `SchemeOverride` pins a subtree to one scheme (the
full-screen QR is always light). A ready reward is a `primarySoft` row with a full `primary`
border and a `primary` chip; no side bars.

**The till** (staff Scan tab): a recorded stamp or reward turns the customer's card into solid
`primary` ink with `onPrimary` text and a check in a punched hole; a failure is a `danger` `Notice`
whose title says whether anything was recorded. Actions sit at the bottom in thumb reach, the
harmless one ("scan next") where the +1 was. No authored motion: it is used a hundred times a day.

**Rules for later screens**
- Never use `numberOfLines` on user-facing copy; let rows wrap. Russian runs about 20% longer.
  (One exception: the Scan tab's place header, whose full text is shown where it is chosen.)
- Touch targets at least 44 pt (`touchTarget`). Every control has a role and a label.
- Press feedback is instant: darker fill and scale 0.97. Add other motion only through the `animate-expo` skill.
- No gradients, glass, emoji icons or coin/trophy imagery. Copy is plain and short.
