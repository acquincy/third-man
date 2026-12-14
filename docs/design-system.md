# Design system: season cards

Written 8 December 2026, after the revamp; the card sections were rewritten on 12 December 2026
for the FC-style card (`fc-card-plan.md` has the reasoning). This is the current direction. The
two earlier plans (`design-unslop-plan.md`, `viral-design-plan.md`) are kept for their
reasoning; where they disagree with this page, this page wins.

See it running at `/styleguide` (reached by address only, not linked from the dock).

## The idea

Every player has one **season card**, laid out like a football-game player card: a shield with
the overall and position down the left, the player's cut-out, the surname, a row of six face
stats and a base row of flag, league and crest. The card is the same object everywhere: on the
profile, in a head-to-head, in a rail of suggestions, on the home page's debate, and in the
picture that gets shared.

The layout follows the genre; the artwork is our own. Frames are drawn in SVG and CSS, the type
is Big Shoulders Display, and no game publisher's logos, card art, typefaces or product names
appear.

What the card is not, on purpose:

- No made-up numbers. The overall is the real role score (50 is the median player), not
  stretched to look like a game rating, and there is no PAC: FotMob has no speed data, so the
  slot is accuracy (ACC).
- No green-to-red stat colours. Figures stay in the tier's ink; weight shows quality.

## Principles that carried over

- **One bright element per screen.** Signal yellow `#F5D500` is the verdict, the leading bar,
  or the one action. Never two of them in view at once.
- **Winning is shown by weight, not hue.** The better value is brighter and heavier; the
  other is dimmed. Yellow and blue only tell side A from side B in a head-to-head.
- **The halfway line.** One dashed line marks the median of the field in every chart:
  percentile bars grow from it, race charts and scatters draw it.
- **No fake data.** Every figure comes from the dataset. Thin samples say so ("Early read",
  "Low sample", void rounds). A board a competition cannot fill is not shown.
- **Reduced motion is respected.** The card flip, the walk-on and the count-up all stand still
  under `prefers-reduced-motion`.

## Tokens (`src/index.css`)

The palette is **matte black** (retuned 14 December 2026). The surfaces are pure neutral greys
(red = green = blue), so nothing reads blue or purple. Elevation is three things together: a
small lightness step, a hairline, and a soft shadow. Nothing is glossy: no gradients on
controls, no glows on panels. The token names did not change, so every utility
(`bg-surface`, `text-ink-3`, `border-line`...) still works.

| Token | Value | Use |
|---|---|---|
| scrim | `#040404` | Behind modals |
| sunken | `#060606` | Wells: tab tracks, chart beds, inputs |
| canvas | `#0a0a0a` | The page |
| surface | `#121212` | Panels |
| dock | `#141414` | The dock and the top bar |
| overlay | `#171717` | Layers over a panel |
| raised | `#1b1b1b` | Controls, popovers, the chosen tab |
| hover | `#252525` | Hover and open states |
| stock / stock-2 | `#181716` / `#201f1d` | Card paper, a touch warmer than the page |
| line-soft / line / line-strong / line-hover | ink at 6% / 9% / 15% / 24% | Hairlines |
| ink | `#f2f0ea` | Main text |
| ink-2 | `#cbc9c2` | Secondary text |
| ink-3 | `#a6a59f` | Quiet text |
| ink-4 | `#8e8d87` | Small labels, the quietest text allowed |
| signal / signal-hover / signal-ink | `#f5d500` / `#ffe033` / `#0f0f0f` | The one bright element, and the text on it |
| rival | `#5ab8ff` | Side B in a head-to-head |
| mid / low | `#f59e0b` / `#f0575c` | Middle tier; errors only |
| hot / rise | `#ff8a3d` / `#3ddc97` | In-form board |
| bar / neutral-bar | `#333333` / `#555555` | Bar tracks and neutral bars |
| rarity-base / rare / elite / icon | `#b98257` / `#c3cad6` / `#dcb450` / `#9fe3d8` | Rarity marks (bronze, silver, gold, pearl); the card finishes themselves are the `.fc-card` foils |
| shadow-panel | top highlight 4% white, 1px dark edge, short soft drop | `.panel` |
| shadow-card / shadow-pop | deep soft drops | Season cards; popovers and menus |

The text stays a slightly warm "ticket paper" white: on neutral black it sits well with the
yellow, and it is the only warmth on the page besides the cards.

### Contrast (WCAG 2 ratio, computed from the values above)

AA needs 4.5 for text. Every text role passes on every surface, hover included.

| Text | canvas | sunken | surface | overlay | raised | hover |
|---|---|---|---|---|---|---|
| ink | 17.37 | 17.78 | 16.44 | 15.73 | 15.11 | 13.45 |
| ink-2 | 11.95 | 12.23 | 11.31 | 10.82 | 10.39 | 9.25 |
| ink-3 | 8.02 | 8.21 | 7.59 | 7.26 | 6.98 | 6.21 |
| ink-4 | 5.95 | 6.09 | 5.63 | 5.39 | 5.18 | 4.61 |
| signal | 13.58 | 13.89 | 12.85 | 12.29 | 11.81 | 10.51 |
| rival | 9.18 | 9.39 | 8.68 | 8.31 | 7.98 | 7.11 |
| mid | 9.22 | 9.43 | 8.72 | 8.35 | 8.02 | 7.14 |
| low | 5.87 | 6.00 | 5.55 | 5.31 | 5.10 | 4.54 |
| hot | 8.44 | 8.64 | 7.99 | 7.64 | 7.34 | 6.54 |
| rise | 11.20 | 11.46 | 10.60 | 10.14 | 9.75 | 8.67 |

signal-ink on signal is 13.14, on signal-hover 14.57, on ink (the primary button) 16.82.
`bar` and `neutral-bar` are fills, not text: 1.38 and 2.51 on surface, so never put meaning
on a bar's colour alone (the value is always printed).

Type: **Big Shoulders Display** (800 for names and headlines, 900 for scores) and **Inter**
for everything else, figures included (tabular numerals). Card sizes are in `cqw`, so a card
is the same drawing at 150px and at 600px.

## Where CSS goes (`src/styles/`)

`src/index.css` holds the `@theme` tokens, the base layer and the old utility classes
(`font-editorial`, `font-score`, `label-quiet`, `halfway-line`, `halfway-key`, `poster-in-*`,
`vs-glow`, `vs-beacon`). It imports one file per area, so two people never edit the same file:

| File | What belongs there |
|---|---|
| `foundation.css` | Buttons, tabs, panels, headings, chips (the classes below). Not for page rules. |
| `shared.css` | Parts used on more than one page: dropdowns, modals, search, the share dialog |
| `nav.css` | The desktop top navigation, the dock, the search trigger |
| `cards.css` | Season cards: `.season-card`, `.card-flip*`, `.fc-*`, the tier finishes |
| `charts.css` | Radar, scatter, race, shot map, percentile bars, chart tab bars |
| `home.css` | Home page (`IndexView` and its parts) |
| `profile.css` | Profile page (`ProfileView` and its parts) |
| `vs.css` | Head to head (`VsView` and its parts) |

How to write rules in these files:

- Tailwind inlines the imports into `index.css`, so each file sees the whole theme. `@apply`,
  `var(--color-surface)`, `--spacing(3)` and variants inside `@apply` (`md:px-4`) all work.
  Do **not** add `@import "tailwindcss"`, `@reference` or a second `@theme` to them.
- Put rules inside `@layer components { ... }`. Then a Tailwind utility on the same element
  still wins, which is what a reader of the JSX expects. Leave a rule unlayered only when it
  must beat utilities (as `.font-editorial` does), and say why in a comment.
- New `@import` lines go at the top of `index.css` with the others; an `@import` after any
  other rule is ignored by the browser.
- Use the tokens, never a hex value for a surface, line or text colour.
- Keyframes need no reduced-motion block: `index.css` already stops all animation and
  transitions under `prefers-reduced-motion`. Add one only when the resting state must change.

```css
/* src/styles/home.css */
@layer components {
  .story-rail {
    @apply flex gap-3 overflow-x-auto;
    border-top: 1px solid var(--color-line);
  }
}
```

## Controls and surfaces (`src/styles/foundation.css`)

All of these are in the components layer: add utilities freely (`btn btn-primary w-full`).

The 3D language is matte. A control is a flat-coloured key with a faint highlight along its
top edge, a solid darker edge under it, and a soft drop shadow. Hover raises it one pixel;
press pushes it down onto its edge and the shadow collapses. Sizes are `clamp()` values that
grow smoothly from a 360px phone to a 1920px desktop.

### Buttons

| Class | What it is |
|---|---|
| `.btn` | The base. Always present. Alone it looks like `.btn-secondary`. |
| `.btn-primary` | The main action: light ink on the dark page (replaces `bg-ink text-signal-ink`) |
| `.btn-signal` | Yellow. The one bright action on a screen; never two in view. |
| `.btn-secondary` | Dark, bordered: every other action |
| `.btn-ghost` | Flat until hovered: toolbars, close buttons, quiet actions |
| `.btn-icon` | Square, icon only. Add to a variant; needs an `aria-label`. |
| `.btn-sm` / (none) / `.btn-lg` | Height 30→34px / 38→44px / 46→54px; padding, type, icon and gap scale with it |

```tsx
<button className="btn btn-primary"><Swords />Compare</button>
<button className="btn btn-signal btn-lg">Reveal the score</button>
<a href="/vs" className="btn btn-secondary btn-sm">Open head to head</a>
<button className="btn btn-ghost btn-icon" aria-label="Close"><X /></button>
<button className="btn btn-secondary" aria-pressed={on}>Per 90</button>
```

- Works on `<button>` and `<a>`. A direct child `<svg>` (a lucide icon) is sized by the
  button; do not pass `size` or `h-4 w-4` unless you need a different size.
- States: `:hover` (only on devices that hover), `:active` and `aria-pressed="true"` (pressed
  in), `:focus-visible` (2px signal ring), `:disabled` and `aria-disabled="true"` (45%, flat).
- On touch screens the hit area is at least 44px even on `.btn-sm`, through an invisible
  `::after`; the button itself keeps its size. So `.btn` is `position: relative` and uses its
  `::after`: do not use `::after` on a button for decoration.
- To retint one button, set its variables instead of fighting the shadow: `--btn-bg`,
  `--btn-bg-hover`, `--btn-fg`, `--btn-border`, `--btn-edge` (the solid edge under it),
  `--btn-h`, `--btn-px`, `--btn-fs`, `--btn-gap`, `--btn-icon`, `--btn-radius`.

### Tabs

| Class | What it is |
|---|---|
| `.tabs` | Optional track round a group: a sunken well that scrolls sideways when it overflows |
| `.tab` | One named tab, 34→40px tall. Quiet text until chosen. |
| `.tab[aria-selected="true"]`, `.tab[aria-current="page"]`, `.tab-active` | The chosen tab: a raised key in ink |

```tsx
{/* Chart tab bar: in a track */}
<div className="tabs" role="tablist" aria-label="Chart">
  <button className="tab" role="tab" aria-selected={tab === 'radar'}>Radar</button>
  <button className="tab" role="tab" aria-selected={tab === 'shots'}>Shot map</button>
</div>

{/* Top navigation: bare tabs, the current page marked for screen readers */}
<nav className="flex items-center gap-1">
  <a className="tab" aria-current="page" href="/">Home</a>
  <a className="tab" href="/vs">Head to head</a>
</nav>
```

The chosen tab is shown by surface and weight, not by yellow, so a tab bar never competes
with the screen's one bright element.

### Panels

| Class | What it is |
|---|---|
| `.panel` | The standard surface: `surface`, hairline, 14px radius, faint top highlight, short shadow |
| `.panel-sunken` | A well: `sunken` with an inner shadow. Chart beds, quiet lists, inside a panel or on the page. |
| `.panel-raised` | One step up: `raised` with the popover shadow. Menus, popovers. |
| `.panel-pad` | Standard inner spacing, 14→24px. Panels have no padding of their own. |

```tsx
<section className="panel panel-pad">…</section>
<div className="panel-sunken p-3">…</div>
```

### Headings

| Class | What it is |
|---|---|
| `.section-head` | The title row: heading on the left, controls on the right, wraps on a phone |
| `.section-kicker` | The small caps line above a title (11→12px, ink-3) |
| `.section-title` | Every section heading: display face, caps, 20→28px |
| `.section-title-sm` | Add to `.section-title` for the heading of a tab panel, chart or card: 16→20px |

```tsx
<header className="section-head">
  <div>
    <span className="section-kicker">This season</span>
    <h2 className="section-title">Stories in the numbers</h2>
  </div>
  <div className="tabs" role="tablist">…</div>
</header>

<h3 className="section-title section-title-sm">Shot map</h3>
```

Player names, scores and the page title keep `font-editorial` / `font-score` with a type-scale
utility; `.section-title` is for headings of sections.

### Type roles

The same kind of text looks the same on every page. These classes carry the face, weight,
numerals and colour; size comes from a type-scale utility on the same element (`text-meta`,
`text-body`, `text-lead`), never a one-off px or rem value.

| Role | Class | What it is |
|---|---|---|
| Page and section titles, player names as headings | `.section-title`, `font-editorial` | Display face, caps |
| Small label | `.section-kicker` | Inter 600, caps, tracked, ink-3: stat labels, column heads, group titles |
| Data figure | `.fig` | Inter 600, tabular lining numerals, ink |
| Quiet figure | `.fig-quiet` | Inter 400, tabular, ink-3: the sample, a zero, the side that trails |
| Hero figure | `.fig-hero` | Display face 800 at `--text-figure`: the one number a block is about (a total, a headline stat). One per block, or one row of totals |
| Hero in a row | `.fig-hero .fig-hero-sm` | The same at `--text-title`: the leader's value on a board |
| Unit | `.fig-unit` | Inter 500 at `--text-meta`, ink-3: "min", "per 90" |
| Sign | `.fig-sign` + `.fig-sign-up` / `.fig-sign-down` | A leading `+` or `−`, set apart so digits stay in one column |
| Chart lettering | `.chart-text` | Inter 500, 11px, ink-3: ticks, axis titles, keys. Works on SVG text |

```tsx
<span className="fig text-body">1,204</span> <span className="fig-unit">min</span>
<dd className="fig-hero">27</dd>
<span className={`race-value ${lead ? 'fig-hero fig-hero-sm' : 'fig text-body sm:text-lead'}`}>…</span>
```

Rules that go with them:

- A player's name in a row or a tooltip is `text-body font-semibold text-ink`; the line under it
  is `text-meta text-ink-3`.
- Secondary text is always `ink-3`. `ink-4` is for separators, tiny icons and input
  placeholders only.
- Numbers: thousands with a comma (`en-US`), a true minus `−` (U+2212) never a hyphen, an en
  dash `–` for a missing value, and one number of decimals per stat in a view.
- Two sizes sit outside the scale on purpose: 11px for chart lettering, the kicker's lower
  bound and keycaps, and 16px for text inputs on a phone (so the page does not zoom).
- The profile's `.pf-fig` and `.pf-total` are the same declarations as `.fig` and `.fig-hero`.
- The season card (`cards.css`) keeps its own type and uses none of these.

### Chips

`.chip` is a small pill for a fact or a filter (22→26px tall); `.chip-signal` and `.chip-rival`
tint it for side A and side B. On a `<button>` or `<a>` it gets hover, press and focus states.

```tsx
<span className="chip">Low sample</span>
<button className="chip chip-signal">La Liga <X /></button>
```

## The card (`src/components/PlayerCard.tsx`)

The shield's path lives in `src/lib/cardShape.ts` (100 × 140 units), so the page and the share
canvas draw the same outline.

- **Front:** down the left edge, the overall (the role score), the position, an EARLY tag under
  the minutes bar, and up to three signature icons (skills in the position's elite tier, 90+;
  a ring at 97+). The cut-out sits on a tinted panel, then the surname, then six face stats
  (label over value), then flag · league code · crest.
- **Back (flip):** each face stat opened up into the metrics behind it, with per-90 values and
  percentiles, then the last five matches and minutes.
- **Tile density:** the small version for rails: overall, position, cut-out, name, flag and
  crest. No stat row.
- **All competitions:** nothing is ranked there, so the overall prints "–" and the six slots
  hold raw season figures: APP, MIN, GLS, AST, RAT, POTM.

Rarity and archetype come from `src/lib/stats/cards.ts`:

- **Rarity** is the role score (0–99, the player's average percentile across the skills their
  position is judged on): Base under 50, Rare from 50, Elite from 62, Icon from 72. A player
  under the minutes bar is always Base. On the December 2026 data that is about 51% Base,
  30% Rare, 14% Elite, 5% Icon.
- **Archetype** names the player's best skill for their position ("Inside forward",
  "Ball-winning midfielder"). It needs three scored skills and a best skill above the
  median; otherwise the card prints the position instead.
- **Face stats** are ranked differently from the overall: against every outfield player in
  the competition (keepers against keepers), so a striker out-shoots a centre-back. Outfield:
  ACC SHO PAS DRI DEF PHY. Keepers: DIV HAN KIC REF SPD PAS. They are display only and never
  decide a VS round, a rarity or a story. The slot-to-metric table is in `stats-model.md`
  and `catalog.ts`.
- **Finishes:** Base is bronze, Rare silver, Elite gold, Icon pearl with a moving foil (still
  under reduced motion). Tiles never animate.

## Dropdowns (`src/components/SelectMenu.tsx`)

Every dropdown has one design (full spec in `dropdown-plan.md`):

- **Trigger:** a fully rounded pill on `raised` (hover and open: `hover`), no border, with the
  chosen option's icon, its label in semibold and a chevron that turns when open. Chart titles
  keep their heading size with the pill's hover.
- **Menu:** a `raised` panel with a thin line and a deep shadow. Rows run edge to edge, each with
  a 20px icon, the label (and an optional description), and a check on the chosen row. Hover and
  keyboard focus fill the row with `hover`; disabled rows are dimmed and skipped.
- **Icons:** league filter, country flags; club filter, crests; VS competition, layers, trophy
  and star; chart picker, one glyph per chart; VS player picker, the player's photo.

## Pages

- **Home** (`IndexView.tsx`)
  1. *This week's debate*: two cards and a question, with the score face down until the
     reader taps. The pair comes from `src/data/debates.json`; see below.
  2. *Stories in the numbers*: a rail of claims the data makes by itself (running hot, owed
     assists, big chances missed, the wall, leaking goals, form riser), each with its receipts,
     its sample, and a one-tap comparison. Generators live in `src/lib/stats/stories.ts`, the
     rail is assembled in `src/lib/homeFeed.ts`.
  3. *In form*: most goals and assists over the last five club games, recent runs only.
  4. *Leaderboards*: non-penalty goals, expected assists, non-penalty xG, goals prevented,
     possession-adjusted ball-winning, wonderkids, plus a scatter (npxG vs xA, npxG per shot
     vs shots, goals prevented vs save %), which opens first. A competition dropdown (All
     competitions, the default; League; Champions League) and league and club filters. Under
     All competitions, goals + assists and wonderkids read the all-competitions totals; every
     other board and the scatter read League + Champions League combined, since FotMob
     publishes no detailed stats for domestic cups.
- **Profile** (`ProfileView.tsx`): the card (flippable) beside the header ("Elite card · 74
  OVR · Inside forward", with a popover on how the overall works), the claim, the sample, the
  strengths and weaknesses, the **Attributes** grid (the six face stats, each with the metrics
  behind it), the position radar, the form strip, the shot map, and the full stats table
  folded away at the bottom. A profile opens on All competitions when the player has them,
  which (as on VS) reads League + Champions League combined and is ranked; the raw match-log
  totals are only the fallback for a player with neither line.
- **Head to head** (`VsView.tsx`): both cards, the score in rounds, the verdict sentence, a
  "Card stats · not scored" row comparing the six face stats by weight, then the rounds one by
  one with both players' percentiles in the shared pool. All competitions (the default) scores
  league and Champions League numbers combined.
- **Search** (`CommandSearchModal.tsx`): each result carries its overall in the rarity's
  colour, dimmed for an early read.

## Share cards (`src/lib/cardRenderer.ts`)

Drawn on canvas in three formats (1200×675, 1080×1350, 1080×1920). `drawSeasonCard` draws the
same shield as the page, face stats included (no signature icons yet: canvas has no glyphs).

- **Head to head:** both cards, the score, the verdict headline and sentence, the four rounds
  that decided it (six in the story format), and a footnote saying rounds are decided on
  per-90 rates, with each player's minutes.
- **Profile:** the card, the name with "Elite card · 74 OVR · archetype · club", the claim, and
  the three strengths with values and percentiles.

The post text carries the verdict sentence. The page address is printed on every card.

`scripts/og/generate.mjs` makes the link-preview pictures by opening the app, pressing Share
and reading the card back. It finds things by these labels, so keep them or change the script
in the same commit: "Loading players", "Share card", "Share this result", "Share" (the
dialog), "Wide", "Share card preview", "Share to X".

## Editing this week's debate (`src/data/debates.json`)

Each entry is a question and two FotMob player ids.

- An entry with `from`, `to` (inclusive `YYYY-MM-DD`) and a `fixture` leads the page while
  those dates are current, labelled with the fixture. Use this for a Clásico or a derby: add
  the entry with the week of the match. Take the dates from the fixture list; never guess them.
- Entries without dates take the other weeks in turn, changing every Monday.
- An entry whose players are not in the data, or that pairs a goalkeeper with an outfield
  player, is skipped.
- With nothing usable, the page takes the two best players in one position on the role
  score, a different position each week.

The list ships with undated entries only: no fixture-dated entry has been added yet.
