# Design system: season cards

Written 8 December 2026, after the revamp. This is the current direction. The two earlier
plans (`design-unslop-plan.md`, `viral-design-plan.md`) are kept for their reasoning; where
they disagree with this page, this page wins.

See it running at `/styleguide` (reached by address only, not linked from the dock).

## The idea

Every player has one **season card**: a matchday ticket with a tear-off stub. The card is the
same object everywhere: on the profile, in a head-to-head, in a rail of suggestions, on the
home page's debate, and in the picture that gets shared.

What the card is not, on purpose:

- No shield shape.
- No big overall number with a six-attribute block.
- No PAC/SHO/PAS-style labels. Skills have plain names ("Finishing", "Ball-winning").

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
| rarity-base / rare / elite / icon | `#3a3a41` / `#c3cad6` / `#dcb450` / `#9fe3d8` | Card frames and rarity marks |

Type: **Big Shoulders Display** (800 for names and headlines, 900 for scores) and **Inter**
for everything else, figures included (tabular numerals). Card sizes are in `cqw`, so a card
is the same drawing at 150px and at 600px.

## The card (`src/components/PlayerCard.tsx`)

- **Front:** stub (position, rarity), the club's colour field with crest and cut-out, name
  plate with archetype and club, the three best skills as bars from the halfway line, and a
  footer with minutes and games.
- **Back (flip):** radar, strengths and weaknesses with values and percentiles, last five.
- **Tile density:** the small version for rails: stub, field, name, archetype.

Rarity and archetype come from `src/lib/stats/cards.ts`:

- **Rarity** is the role score (0–99, the player's average percentile across the skills their
  position is judged on): Base under 50, Rare from 50, Elite from 62, Icon from 72. A player
  under the minutes bar is always Base. On the December 2026 data that is about 51% Base,
  30% Rare, 14% Elite, 5% Icon.
- **Archetype** names the player's best skill for their position ("Inside forward",
  "Ball-winning midfielder"). It needs three scored skills and a best skill above the
  median; otherwise the card prints the position instead.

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
     vs shots, goals prevented vs save %). A League / Champions League / All competitions
     toggle and league and club filters. All-competitions totals carry goals, assists and
     ratings only, so that view shows goals + assists and wonderkids and says why.
- **Profile** (`ProfileView.tsx`): the card (flippable) beside the claim, the sample, the
  strengths and weaknesses, the form strip, the shot map, and the full stats table folded
  away at the bottom.
- **Head to head** (`VsView.tsx`): both cards, the score in rounds, the verdict sentence, then
  the rounds one by one with both players' percentiles in the shared pool.

## Share cards (`src/lib/cardRenderer.ts`)

Drawn on canvas in three formats (1200×675, 1080×1350, 1080×1920). `drawSeasonCard` draws the
same ticket as the page.

- **Head to head:** both cards, the score, the verdict headline and sentence, the four rounds
  that decided it (six in the story format), and a footnote saying rounds are decided on
  per-90 rates, with each player's minutes.
- **Profile:** the card, the claim, and the three strengths with values and percentiles.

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
