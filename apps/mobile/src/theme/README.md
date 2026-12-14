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
(`title` 28/700, `body` 17, `label` 15/600, `caption` 14). Digits that people compare or type
(codes, stamp counts) use `tabular-nums`.

**Shape**: radius `md` 12 for fields and buttons, `pill` for switches and chips. The signature is
the **punched hole**: a filled `primary` circle (wordmark dot, the six code dots). Stamp progress in
Task 12 should use the same holes, empty outline then filled, not stars or coins.

**Spacing**: 4-point scale; screens pad `xl` (24) and stack sections with `xl`. More space above a
heading than below it.

**Components** (`components/`): `Screen` (safe area + scroll, so long Russian text or big fonts
scroll and never clip), `Text`, `Button` (`primary` one per screen, `quiet` for text actions),
`TextField` (label above, error line below announced as an alert), `SegmentedSwitch`, `Wordmark`.

**Rules for later screens**
- Never use `numberOfLines` on user-facing copy; let rows wrap. Russian runs about 20% longer.
- Touch targets at least 44 pt (`touchTarget`). Every control has a role and a label.
- Press feedback is instant: darker fill and scale 0.97. Add other motion only through the `animate-expo` skill.
- No gradients, glass, emoji icons or coin/trophy imagery. Copy is plain and short.
