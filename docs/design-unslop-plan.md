# Third Man — design unslop plan

> **Status, 8 December 2026.** This plan was carried out, and the revamp that followed built
> on it. The current direction is in [`design-system.md`](design-system.md).
>
> Still in force: one bright element per screen, yellow with one job, winning shown by weight
> not hue, the halfway line as the signature, no fake data, no glass.
>
> Changed since: the display face is Big Shoulders Display (Barlow Condensed is only a
> fallback), the palette moved to the night-match ramp, every player is drawn as a season
> card, and the home page's "League leaders" band and matchup carousel were replaced by the
> debate, the story rail, the in-form list and the leaderboards.

Audit date: 6 December 2026, branch `redesign/stats-ui`. Every screen was
checked running at 1440 and 375 wide (home, all debate tabs, scatter, profile,
head-to-head, search, export) and against the source.

Method: the redline passes of the `unslop` skill in this repo (by Damir
Sokolovsky, CC BY 4.0), applied to this product.

## Verdict

The product thinking is good and stays: verdict sentences above each chart,
percentile bars that diverge from the median, real headshots and club badges,
a disciplined token set in `src/index.css` lines 1–110.

The slop is one layer painted over that system, plus an accent that means too
many things. Five problems account for almost everything:

1. **A "liquid glass" skin overrides the design tokens.** `src/index.css`
   lines 123–226 restyle utility class names globally. `button.rounded-lg`
   is forced to a pill, `.hover\:bg-signal-hover` turns the primary button
   into a clear droplet, `[class*="bg-scrim/"]` adds a 14px blur. The markup
   no longer describes what renders.
2. **Yellow has seven meanings.** Brand, active tab, primary action, chart
   leader, stat winner, "elite" tier, position badge. 63 uses. On the
   head-to-head screen the winner's bar is yellow on either side, while the
   radar next to it uses yellow for player A and blue for player B.
3. **Everything shouts in the same voice.** Condensed uppercase is used for
   player names, every card title and every label, so the names and numbers
   that should lead do not.
4. **Equal boxes.** Four identical leaderboard cards with icon tiles, three
   identical stat cards, pills for every control.
5. **Mobile is broken in the two hero cards.** Not slop, but it undermines
   everything else. See "Bugs" below.

This is medium slop on a sound base. The plan removes the skin, gives yellow
one job, and spends the saved richness on two moments.

## Direction

- **Product.** Third Man lets football fans settle arguments about players in
  Europe's top five leagues, with rankings, percentile profiles and
  head-to-head graphics made to be shared.
- **Character.** Partisan, exact, printed.
- **World.** Matchday under floodlights: the stadium scoreboard, the
  teamsheet, the back page. Flat ink on black, painted lines, no glass.
- **Moments.** (1) The head-to-head scoreline, set like a scoreboard.
  (2) The race chart on the home page, where one bar is the answer.
  The export card is moment 1 printed.
- **Signature.** The halfway line: one dashed line marking the median of the
  field, drawn the same way in every chart. It already exists in the radar
  (the 50 ring), the percentile bars (centre) and the scatter (`avg`). It
  becomes consistent and named once per chart.

Kept as brand: the three-figure mark, the italic wordmark, yellow `#F5D500`,
Barlow Condensed for names and scores, the floating dock.

## Colour rules after the change

| Colour | Only job |
| --- | --- |
| Yellow `signal` | The answer: the leading row, the selected player, player A in a head-to-head, the active nav item |
| Blue `rival` | Player B in a head-to-head, everywhere on that screen |
| Off-white `ink` | Primary buttons (dark text), headline numbers |
| Red `low` | Bottom-decile percentile only |
| Club colours | Avatar ring and the profile stripe, nothing else |

Winning a stat is shown by weight and brightness, never by hue: the winner's
value is bold and its bar is full strength, the loser's bar drops to 35%.

## Audit and fixes

### Global (src/index.css, App.tsx, BottomDockNav.tsx)

| Sign | Where | Fix |
| --- | --- | --- |
| Radial yellow and blue washes behind the page | `index.css:133` `body::before` | Delete. Solid canvas |
| Glass panes with inner highlights and drop shadows on every card | `index.css` `.bg-surface`, `.bg-raised`, `.bg-overlay` overrides | Delete the overrides. Depth from the existing surface steps and hairlines |
| Near-black canvas `#050507` only works with glass on top | `@theme` | Graphite steps: canvas `#0c0c0d`, sunken `#09090a`, surface `#141415`, raised `#1c1c1e`, hover `#232325` |
| Every control forced to a pill | `index.css:209` | Delete. Radius by size: controls 8, rows 8, cards 14, dialogs 16. The dock is the only pill |
| Catch-light on every bar | `index.css:216` | Delete. Flat fills, 2px radius ends |
| Primary button is a glass droplet with yellow text | `index.css` `.hover\:bg-signal-hover` | Delete. Primary is off-white with dark text, one per screen |
| Frosted header | `App.tsx:300` `glass-frost` | Solid canvas with a hairline |
| Dock: blur, droplet, catch-light, overshoot easing | `BottomDockNav.tsx:96–102` | Solid raised pill with a hairline. Active item is a surface step with a yellow icon. 200ms, no overshoot |
| Loading state is two empty boxes | `App.tsx:328` | Skeleton in the shape of the race chart rows |
| Logo scales on hover | `BrandMark.tsx:58` | Remove |
| JetBrains Mono for all figures. Its slashed zero reads as 8 in the stat tables (`Red cards 0`) | 34 `font-mono` uses | Figures in Inter with `tabular-nums`. Mono stays only on keycaps. Drops one font load |
| 22 different font sizes, 106 arbitrary `text-[Npx]` | all components | Eight steps as theme tokens: 12, 13, 15, 20, 28, 44, 64, 96 |
| Condensed caps on every card title | 25 `font-editorial` uses | Display face only for player names, scores and the page title. Section and card titles become sentence case sans, 20px, weight 500 |
| Tracked uppercase micro labels | 14 `label-caps` uses | Sentence case, 12px, muted |
| Off-grid one-offs | `h-[7px]`, `h-[9px]`, `w-[68px]`, `pl-[72px]`, `sm:w-[250px]`, `min-h-[34px]` | 4px scale. The 44px touch targets stay |
| Width animated on bars | `RaceCharts.tsx:397` | `transform: scaleX` with origin left |

### Home (IndexView.tsx, RaceCharts.tsx, ScatterPlot.tsx)

| Sign | Fix |
| --- | --- |
| Yellow `2026/27` badge beside the title | Quiet muted text on the title baseline |
| Filters float alone on the right with an empty band above the section | Move into the "The big debates" header row |
| Seven pill tabs, each with a different icon | Text tabs on one underline, no icons. Scatter sits after a divider because it is a different kind of view |
| Race chart rows are all the same weight | Row 1: name in the display face, figure at 44px, full-strength bar. Rows 2–10: dimmed fills, figures at 20px. Halfway line drawn at the pool median |
| `+` on every row at all times | Desktop: visible on row hover and focus. Touch: always visible |
| Four equal leaderboard cards with icon tiles (`Sparkles` for creators), four yellow numbers, mini bars beside each value | One "League leaders" band on a single surface, four columns split by hairlines, no icons, no mini bars, leader figures in off-white. This is the "rules instead of cards" idea already approved for leaderboards in `visual-polish-parked.md` |
| Leaderboards come before the debates in the DOM but after them on screen | Match DOM order to visual order |
| Scatter quadrant tinted yellow, labels in tracked caps | Neutral quadrant step, sentence case labels, halfway lines dashed and labelled "median" |
| `1 assists` | Pluralise (`RaceCharts.tsx:71`) |
| "Tap a name" on desktop | "Select a name" |

### Profile (ProfileView.tsx, RadarPlot.tsx)

| Sign | Fix |
| --- | --- |
| Compare and export float above the card with nothing beside them | Move into the top right of the hero card |
| Yellow position badge plus three mono pills | One line of muted text: `Winger / attacking mid · 19 · Spain` |
| Three equal stat cards, first number yellow | One stat strip inside the hero, split by hairlines, figures off-white, each with its percentile among the role group |
| Tier colours yellow, amber, red on the percentile bars | Top decile yellow, above median off-white, below median grey, bottom decile red. Halfway line labelled "median" once in the table header |
| Filled grey `?` help discs | Line icon in the muted text colour |
| Yellow count pill on "Compare against", matchup chips as pills | Count as muted text, chips at 8px radius |

### Head-to-head (VsView.tsx)

| Sign | Fix |
| --- | --- |
| The scoreline `14 – 4` is smaller than the names | Scoreline at 96px in the display face, centred, with a verdict sentence under it built from the existing tally, as on the home page |
| Two full-width pill dropdowns above the names | The name is the trigger, with a chevron |
| Winner bars yellow on both sides (`VsView.tsx:656–657`) | Side colours: A yellow, B blue. Winner by weight and brightness |
| Both minutes bars yellow | Neutral |
| Lower-is-better rows (fouls, cards) draw their bars differently from every other row, with no explanation | One bar logic for all rows, with a small "fewer is better" note on the group |
| A lone share button under the table | Next to export in the hero, same position as on the profile |

### Dialogs (CommandSearchModal.tsx, ExportCardModal.tsx, cardRenderer.ts)

| Sign | Fix |
| --- | --- |
| Frosted sheet over a blurred page | Solid overlay surface over a plain 60% scrim |
| Export artwork: three colour glows, grain, vignette, glass panels, 36px shadow blur (`cardRenderer.ts:325–452`) | Flat scoreboard card: solid black, hairline grid, club stripe, name and scoreline in the display face, the halfway line in every chart |
| Two stacked full-width pill buttons, "Copy Image to Clipboard" | Primary "Download PNG" in off-white, secondary "Copy image" |
| Unlabelled round icon button under the preview | Give it a text label |
| "Dataset Unavailable" | "Dataset unavailable" |

### Bugs found during the audit

- **Duplicate avatars on mobile.** `PlayerAvatar` hard-codes `inline-flex`,
  which beats the `hidden` passed in by the caller, so both the small and the
  large avatar render. This squeezes the profile name into an 81px column
  (`MBA / PPÉ`) and overlaps the head-to-head scoreline. Fix: render one
  avatar and size it with a responsive class.
  `ProfileView.tsx:659–660`, `VsView.tsx:465–466, 535–536, 975–976`.
- **`visual-polish-parked.md` is out of date.** It says the app is mono-first
  and that `.font-editorial` aliases JetBrains Mono. Update it when this
  lands.

## Order of work

Each phase leaves the app shippable. Check 1440 and 375 after each one.

1. **Bugs and skin.** Fix the avatar bug. Delete `index.css` from line 123
   to the end. Set the
   graphite ramp and the radius rules. Flatten header, dock and dialogs.
   Largest visible change, smallest diff.
2. **Colour.** Apply the colour table. Off-white primary. Side colours in
   head-to-head. New percentile tiers.
3. **Type and copy.** Eight-step scale, display face restricted, sentence
   case labels, mono removed from figures, copy fixes.
4. **Layout.** Home header row and text tabs, the League leaders band,
   profile hero with stat strip, head-to-head hero with scoreline and verdict.
5. **Signature and moments.** Halfway line across race chart, percentile
   bars, radar and scatter. Race chart leader row.
6. **Export card.** Redraw `cardRenderer.ts` to match, both formats.
7. **Motion and spacing.** Dock easing, `scaleX` bars, off-grid values.

## Not changing

The three views and their section order, the dock, the wordmark and mark, the
brand yellow, Barlow Condensed, the full percentile table, the data layer.

## Open choices

- Inter stays as the interface face. It was a default, but it is doing its
  job at 13px and the real problem was the mono. Say so if a face with more
  character is wanted and one will be tested against the stat tables.
- The race chart's halfway line needs a median for the filtered pool. It is
  computed from data already loaded, but it is a new mark on that chart.
