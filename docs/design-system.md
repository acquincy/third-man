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
  slot is pressing (PRS).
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

| Token | Value | Use |
|---|---|---|
| canvas / sunken | `#0a0b0d` / `#07080a` | Page, wells |
| surface / raised / hover | `#121317` / `#1a1c21` / `#22242b` | Panels, controls |
| stock / stock-2 | `#17161a` / `#1f1e23` | Card paper |
| ink, ink-2, ink-3, ink-4 | `#f2f0ea` → `#878680` | Text, strongest to quietest |
| signal | `#f5d500` | The one bright element |
| rival | `#5ab8ff` | Side B in a head-to-head |
| low | `#e5484d` | Errors only |
| rarity-base / rare / elite / icon | `#b98257` / `#c3cad6` / `#dcb450` / `#9fe3d8` | Rarity marks (bronze, silver, gold, pearl); the card finishes themselves are the `.fc-card` foils |

Type: **Big Shoulders Display** (800 for names and headlines, 900 for scores) and **Inter**
for everything else, figures included (tabular numerals). Card sizes are in `cqw`, so a card
is the same drawing at 150px and at 600px.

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
  PRS SHO PAS DRI DEF PHY. Keepers: DIV HAN KIC REF SPD PAS. They are display only and never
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
