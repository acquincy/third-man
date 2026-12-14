# Plan: FC-style player cards

Written 12 December 2026. Status: Phases 0, 1, 2 and the docs in Phase 4 are built on
`feat/fc-cards`; Phase 3 (the rarer card designs) is not started.

The request has three parts, done in this order:

1. Give player profiles, and every other place a card appears, the FC Ultimate Team card layout,
   with this app's stats mapped onto the card's stat slots.
2. Put the rating system the app already has (role score and rarity) on the card.
3. Improve the design of the rarer cards.

This plan **reverses** part of `design-system.md`, which says "No shield shape", "No big overall
number with a six-attribute block" and "No PAC/SHO/PAS-style labels". When this ships,
`design-system.md` is rewritten, and this page wins until then. The rule "No fake data" stays: it
shapes most of the decisions below.

---

## 1. What an FC card is made of

Order on the card, from top to bottom:

| Zone | What's in it |
|---|---|
| **Shape** | A shield, roughly 5:7, with angled or curved shoulders at the top and a pointed or rounded base. Each card type has its own frame. |
| **Top-left column** | Overall rating (largest number on the card), position under it. On special cards, PlayStyle+ icons run down the left edge under the position. |
| **Picture** | Player cut-out, top right and centre, overlapping the frame's inner edge. |
| **Name** | Surname in capitals, centred, under the picture. |
| **Face stats** | One row of six: label over value. Outfield: PAC SHO PAS DRI DEF PHY. Keepers: DIV HAN KIC REF SPD POS. |
| **Base row** | Nation flag, league badge, club crest. |

Each face stat is a weighted roll-up of the game's detailed attributes. For example, PAC rolls up
acceleration and sprint speed, and SHO rolls up finishing, shot power and long shots. EA doesn't
publish the weights. The overall is weighted by position, so it isn't the average of the six
face stats.

**Colours and tiers.** Bronze is up to 64, silver 65 to 74, gold 75 and up. Each colour has a
common and a "rare" version (the rare one is decorated). Special cards (in-form, team of the
season, Icons, Heroes) have frames of their own.

**Matching the look.** The layout, the reading order and the stat-row convention are matched
exactly. The artwork is our own: frames are drawn in SVG and CSS, the type is Big Shoulders
Display, which the app already uses, and no EA logos, card art, typefaces or names ("Ultimate
Team", "TOTW", "FUT") appear. Players' club crests and headshots are used as they are today.

---

## 2. Mapping the app's stats onto the card

### 2.1 Overall = the role score (the app's existing rating)

`roleScore()` in `src/lib/stats/percentiles.ts` is already a 0–99 number. It is the player's
average percentile across the skills their position is judged on, measured against players in
the same position. Rarity already comes from it, so it becomes the card's overall without
changing:

- **OVR** = `card.roleScore`.
- **Under the minutes bar:** the number is printed dimmed with a small "EARLY" tag, and the card
  stays Base. This follows the existing rule.
- **All competitions:** nothing is ranked, so there is no overall. The slot shows "–" and the stat
  row switches to the fallback in 2.4.

The scale differs from FC's. Here, 50 is the median player in the pool and 72 is top 5%. In FC,
the median of the same players would be about 75. Stretching the role score to look like FC
numbers would mean making up a rating, so the plan is to print the real number and explain it
in an info popover ("Role score: average percentile against big-5 wingers"). `InfoPopover.tsx`
already exists for this. See decision D2.

### 2.2 Face stats: compared with all outfield players, not the player's position

The six face stats need a different reference group from the overall. Percentiles today are
measured within a position. Measured that way, a centre-back who scores headers could show SHO
88, which reads as wrong on an FC card. FC face stats are absolute: strikers shoot better than
centre-backs.

So:

- **OVR** stays measured within the position, like today. That keeps rarity, VS and stories
  unchanged.
- **Face stats** are measured against **every outfield player in the same scope** (big-5, one
  league, or the Champions League). This adds one pool per scope: `buildPeerPool(candidates,
  ['CB','FB','CM','AM','W','ST'])`, cached the same way as `poolFor`.
- **Keepers'** face stats are measured against keepers only.

Each face stat is calculated the same way as `roleScore`: metric percentiles are averaged within
each skill, then the skills are averaged, so a skill with several metrics doesn't count more.
Metrics below their minimum sample drop out. A face stat with no metrics left prints "–".

### 2.3 The mapping

**Outfield**

| Slot | Skills | Metrics (all in `catalog.ts`) |
|---|---|---|
| **ACC** (in place of PAC, see D1) | scoring (shooting accuracy), security (passing accuracy) | `conversion`, `sotPct`, `finishingPerShot`, `passPct`, `longPct` |
| **SHO** | scoring, chanceGetting, shotQuality | `npg`, `npxg`, `boxTouches`, `npxgPerShot` |
| **PAS** | creation, progression, security (passing) | `xa`, `chancesCreated`, `bigChancesCreated`, `crossesWon`, `lbp`, `longBalls`, `passPct` |
| **DRI** | carrying, security (ball retention) | `dribbles`, `dribblePct`, `dispPer100` |
| **DEF** | ballWinning, containment, boxDefending | `tklIntPadj`, `recoveriesPadj`, `dribbledPast`, `clearancesPadj`, `blocksPadj` |
| **PHY** | duels, aerial | `duelPct`, `aerialsWon`, `aerialPct` |

**Keepers**

| Slot | Metric | Why |
|---|---|---|
| **DIV** | `goalsPrevented` | Shots kept out beyond what's expected: the closest thing to diving range |
| **HAN** | `highClaims` | Crosses caught |
| **KIC** | `gkLongPct` | Long distribution |
| **REF** | `savePct` | Share of shots on target saved |
| **SPD** | `sweeper` | Getting off the line to clear or intercept |
| **PAS** (in place of POS, see D1) | `gkPassPct` | Short distribution |

**ACC (accuracy)** asks one question of every outfield player: when he shoots or passes, how
often does the ball go where it was meant to? It replaced PRS (pressing, `possWonF3`) in
December 2026. Every part is a rate, so volume never enters; SHO and PAS already reward how much
a player shoots and creates.

| Skill | Metric | What it is | Minimum |
|---|---|---|---|
| Shooting accuracy | `conversion` | Non-penalty goals / non-penalty shots | 10 non-penalty shots |
| | `sotPct` | Shots on target / shots, scored penalties out of both | 10 shots |
| | `finishingPerShot` | (npG − npxG) / non-penalty shots: conversion with chance quality taken out | 10 non-penalty shots |
| Passing accuracy | `passPct` | Passes completed | 300 passes |
| | `longPct` | Long balls completed | 30 long balls, and 300 passes |

- The three shooting rates average into one number and the two passing rates into another, and
  ACC is the mean of the two, so neither side counts twice.
- A player with too few shots is read on passing alone (most centre-backs); one with too few
  passes on shooting alone (most strikers before the winter). With neither, the slot prints "–".
- Long-ball accuracy only refines pass accuracy. It never stands in for it: without a pass
  sample, 30 clearances down the line would be a player's whole passing record.
- Left out on purpose: dribble success (already in DRI), cross accuracy (FotMob only publishes
  it on player pages, so feed-only players have none) and xGOT (penalties cannot be separated).
- Known limit: pass completion is ranked across the whole outfield, and centre-backs play the
  safest passes, so the very top of ACC is mostly tidy centre-backs and holding midfielders read
  on passing alone. Group averages are close (December 2026, big five: CB 55, CM 55, ST 57,
  AM 50, W 46, FB 40). A position-relative pass rate would need the player's position in
  `MetricContext`.
- Pressing is still a judged skill: VS rounds, radars, archetypes and signature icons keep
  `possWonF3`.

Display-only metrics (`savePct`, `goals`, ratings) may feed a face stat because face stats are
also display-only. Rule for the code and the docs: **face stats never decide a VS round, a
rarity or a story.** Those keep reading from `catalog.ts` as they do now.

### 2.4 When there is no ranking (all competitions)

All competitions has no percentiles, so the six slots hold raw season figures with their own
labels: **APP, MIN, GLS, AST, RAT, POTM**. All six come from `player.line` and `player.allx`. The
layout stays the same and no number is invented.

### 2.5 PlayStyle-style icons from existing tiers

Up to three small icons run down the left edge under the position. Each is a **skill where the
player is elite in their position** (`tierFor(pct) === 'elite'`, 90 or above), taken from
`card.skills`. At 97 or above the icon gets a "+" ring. Each icon is a lucide glyph assigned to
a skill (for example `Crosshair` for scoring, `Wind` for carrying, `Shield` for ball-winning),
with the skill's name as its label. These come from existing data and need no new judgement.

### 2.6 Where each number appears

| Place | What it shows |
|---|---|
| **Card front (full)** | OVR, position, icons, cut-out, name, six face stats, flag · league · crest |
| **Card tile (rails, debate, VS picker)** | OVR, position, cut-out, name. The FC small-card style, with no stat row |
| **Card back (flip)** | The six face stats opened up: each slot heads a short list of its metrics with the per-90 value and percentile, like FC's detailed-stats screen. Last five games stay at the bottom. The radar moves off the card (see next row) |
| **Profile page** | Hero card, as today. New **Attributes** section: six groups in a 3×2 grid, each with a header (`PAS 84`) and its metrics as `PercentileBar`s. The radar (`RadarPlot.tsx`) stays as the position view. Strengths and weaknesses stay |
| **Profile header** | "Elite card · 74 OVR · Inside forward", with the popover that explains the role score |
| **VS page** | Both cards, then a face-stat row comparing the two sides (weight, not hue, marks the better side) **above** the rounds, labelled "Card stats: not scored". The rounds still decide the result |
| **Search results** (`CommandSearchModal.tsx`) | A small OVR chip in the rarity colour next to each name |
| **Share images** (`cardRenderer.ts`) | `drawSeasonCard` redrawn as the shield with the same zones. The profile format adds the six face stats under the claim |

Nation flags: there are none in the repo yet. Add `flag-icons` (MIT) and map FotMob's
three-letter codes to its ISO-2 names, including the home nations `gb-eng`, `gb-sct`, `gb-wls`
and `gb-nir`, in a new `src/lib/flags.ts`. There are no league logos either, so that slot shows
the league's short code (`PL`, `LaLiga`) as a chip. Club crests come from `ClubBadge` as now.

---

## 3. Rarity: the existing tiers on FC materials

The cut-offs stay as they are (`RARITY_CUTS`: Base under 50, Rare 50, Elite 62, Icon 72). About
51%, 30%, 14% and 5% of players fall in each. Each tier gets an FC-style material:

| Tier | Material | Rating and text colour |
|---|---|---|
| Base | Bronze: matte copper-brown, no pattern | Dark brown ink on light bronze |
| Rare | Silver: brushed metal | Graphite ink |
| Elite | Gold: polished, with a pattern | Deep brown-black ink |
| Icon | Its own card: cream and pearl holographic foil | Gold-foil ink |

"Early read" cards (under the minutes bar) are always the plain Base material with a stamp.

The labels Base, Rare, Elite and Icon stay. They appear in `debates.ts`, share text, tests and
the profile header (see D3).

---

## 4. Rarer cards, in order of rarity

Every effect below has a still version under `prefers-reduced-motion` and a flat version in
`cardRenderer.ts`. Animations run only while the card is on screen (IntersectionObserver) and
on hover or focus, never on every tile in a rail at once.

**Rare (silver)**
- A brushed-metal gradient plus a fine diagonal hairline pattern (SVG `<pattern>`) on the upper
  half.
- A thin bright inner rim. The rating's ink is a silver gradient (`background-clip: text`).

**Elite (gold)**
- Everything Rare has, in gold.
- An embossed geometric pattern (chevrons radiating from behind the player), drawn as an SVG
  pattern at low opacity.
- **Pointer tilt:** `pointermove` sets `--mx/--my`. The card turns up to 8° and a highlight
  follows the cursor (radial gradient, `mix-blend-mode: soft-light`). On touch screens it
  catches the light once on tap.
- A darker inner panel behind the stat row, so the figures read clearly against the gold.

**Icon**
- Its own frame: extra trim on the shoulders and a second inner rim.
- **Holographic foil:** an animated conic gradient masked by a fine noise or diamond texture,
  plus the Elite pointer highlight.
- A soft halo around the card in the club's colour (`posterField().fill`) at about 25% opacity,
  as the one glow on the page.
- The rating, position and name in gold foil. A slow sheen crosses the picture; this replaces
  the current `.card-sheen`.
- **Walk-out:** the first time an Icon or Elite profile opens in a session, a 1.2 s reveal
  plays: flag, then position, then crest, then the card. It runs once per player per session
  (`sessionStorage`), tapping skips it, and it doesn't run under reduced motion.

The "one bright element per screen" rule: the Icon halo and the signal-yellow claim would both
be on the profile. Under this plan the halo is drawn in the club's colour, not yellow, so the
yellow claim stays the page's one bright element.

---

## 5. How it's built

### Phase 0: face stats in the data layer (no change on screen)
- `src/lib/stats/catalog.ts`: add `FACE_STATS_OUTFIELD` and `FACE_STATS_GK`, each slot with
  `{ key, label, metrics[] }`, matching 2.3.
- `src/lib/stats/cards.ts`: add `faceStats(p, outfieldPool | gkPool)`, which averages within
  each skill then across skills, and `signatureSkills(skills)`, which returns elite skills up to
  three.
- `src/services/playerRepository.ts`: add `faceStatPoolFor(player)`, cached by scope plus
  outfield or GK. Add `face`, `faceKind`, `facePeerLabel` and `signatures` to `SeasonCard`,
  filled in `cardFor`. The existing `roleScore` field is the OVR.
- **Done 12 December 2026** on `feat/fc-cards`, with D1–D4 taken as recommended. Tests are in
  `src/lib/stats/__tests__/face-stats.test.ts`.
- Tests in `src/lib/stats/__tests__/cards.test.ts`, using the existing fixtures (Haaland, Van
  Dijk, Raya, Yamal, Rice):
  - Haaland's SHO is above his DEF.
  - Van Dijk's DEF and PHY are above his SHO.
  - Raya has six keeper slots.
  - Missing metrics give "–".
  - The all-competitions fallback gives raw values.
  - Face stats never change `rarityFor` or `scoreVs`.

### Phase 1: the FC card layout
- `src/lib/cardShape.ts` (new): one set of SVG path data for the shield, in a 100×140 viewBox,
  with a variant for each tier. Both the DOM card and the canvas renderer (`new Path2D(d)` plus
  scale) read from it, so the two can't drift apart.
- `src/components/PlayerCard.tsx`:
  - Rewrite the front around the zones in section 1. Keep the props (`density`, `flippable`,
    `flipped`, `onFlip`, `from`, `animate`) and the `cqw` sizing, so every caller keeps working.
  - Clip the frame with an SVG `clipPath` defined once (`clipPathUnits="objectBoundingBox"`) and
    draw the rim as an SVG layer.
  - Put the clip on `.card-face`, not on `.card-flip-inner`, or the 3D flip flattens.
  - Keep the aria labels, adding OVR and the face stats to them.
- `src/index.css`: replace the ticket frame (notch mask, perforation) with the shield frame and
  tier materials, and keep the flip and reduced-motion rules.
- `src/lib/cardRenderer.ts`: redraw `drawSeasonCard` to match. Keep the dialog labels that
  `scripts/og/generate.mjs` looks for ("Share card", "Share this result", "Share", "Share card
  preview").
- `StyleguideView.tsx`: one card per tier, plus a keeper, an Early read card, an
  all-competitions card and a tile row.

- **Done 12 December 2026** on `feat/fc-cards`. The card itself already shows the overall, the
  EARLY tag, the all-competitions fallback and the signature icons, so those parts of Phase 2 are
  in. Share images draw the shield but not the signature icons (canvas has no icon glyphs yet).
  The radar left the card back; Phase 2 puts it on the profile page.

### Phase 2: the rating system across the app
- OVR, the EARLY tag and the all-competitions fallback on the card (2.1, 2.4).
- Signature icons (2.5).
- Profile Attributes section and the header line with the info popover (2.6).
- VS face-stat row, labelled as not scored.
- Search OVR chip.
- Profile share image gains face stats.

- **Done 12 December 2026** on `feat/fc-cards`: profile header line with the overall and its
  popover, the Attributes grid and the position radar on the profile, the "Card stats · not
  scored" row on VS, and the OVR chip in search. The profile share image already prints the six
  face stats on the drawn shield, so instead of repeating them under the claim it adds the
  overall to the subtitle.

### Phase 3: rarer card designs (section 4)
- Do them in order: Rare → Elite → Icon → walk-out.
- Each tier lands in the styleguide first and is checked at tile (150px) and hero (340px)
  widths before it reaches real pages.

### Phase 4: docs and checks
- Rewrite the card sections of `design-system.md` and add face stats to `stats-model.md`
  ("display only, never scored").
- `npm run lint` and `npm test`.
- Browser check of `/styleguide`, a profile per tier, a keeper, VS and the share dialog, at
  375px and desktop, with reduced motion on and off.
- `npm run build:og` still produces previews.

Suggested PRs: one for Phase 0, one for 1 and 2 (card and rating together, so there is never a
shield with no numbers on it), and one for Phase 3 and the docs.

---

## 6. Risks

- **Expectations about the scale.** Users who know FC will read 68 as an ordinary player. The
  popover, and the tier colour doing the talking, carry most of this. If it still confuses, a
  display map can be added later as D2, option b.
- **Thin face stats.** Early in a season ACC can rest on one side only (shooting or passing),
  and on as few as 10 shots. A slot with nothing over its minimum shows "–" rather than falling
  back to something else.
- **Performance.** Rails of 10+ tiles with foil would be heavy. Tiles get the static material,
  and only full cards in view animate.
- **Canvas parity.** Blend modes and masks don't carry over to canvas exactly. Share images get
  a flat foil gradient and a fixed highlight.

---

## 7. Decisions needed

- **D1: the PAC slot.** FotMob has no speed data, so nothing honest can fill PAC. *Recommended:*
  keep the slot and its position in the row but label it **PRS** (pressing, from final-third
  ball wins; since replaced by **ACC**, accuracy, see 2.3), and label the keepers' sixth slot **PAS** rather than POS. *Alternative:* keep the
  label "PAC" and fill it from a carrying proxy. That breaks "No fake data", so it isn't
  recommended.
- **D2: the overall's scale.** *Recommended:* (a) print the role score as it is. *Alternative:*
  (b) a fixed, published display map, such as `45 + 0.6 × role score`, so the numbers look like
  FC's. It would be clearly documented, but it is a cosmetic change to a real number.
- **D3: tier names.** *Recommended:* keep Base, Rare, Elite and Icon with bronze, silver and gold
  materials. *Alternative:* rename to Bronze, Silver, Gold and Icon, which touches `RARITY_LABEL`,
  share text and tests.
- **D4: stat colours.** FC colours stat values from green to red. *Recommended:* don't. The
  design system says weight shows quality and red is for errors, so figures stay in the tier's
  ink.
