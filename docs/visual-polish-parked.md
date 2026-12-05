# Visual polish — parked ideas

These were considered during the visual-polish pass and deliberately left out of
the current scope. Each one has a low-friction hook if it is picked up later.

## Serif display face

The app is deliberately mono-first. A serif display face would give the
masthead a more editorial voice, but it adds a second font load and fights the
data voice.

Hook: `.font-editorial` in `src/index.css` currently aliases JetBrains Mono.
Point it at a serif (and load the weight in `index.html`) to try the direction
without touching component markup.

## Rules instead of cards

Cards currently carry the hierarchy. A rules-and-gutters layout would be
quieter, but the app has three dense views and cards keep the scan paths clear.

If revisited: keep the percentile table and radar cards, replace only the
leaderboard cards with a shared hairline grid and aligned columns.

## Navigation in the header

The floating dock is part of the identity and keeps the wordmark centred. A
header nav would free vertical space on mobile but would compete with the
search trigger and the wordmark.

If revisited: desktop-only header nav, keep the dock on mobile.

## Photography

No photography in app screens. If ever used, restrict it to OG images and
export cards, never behind live statistics.

## More export formats

The export modal ships 16:9 landscape and 4:5 portrait. Square, story, and a
light-background variant are straightforward additions to `cardRenderer.ts`
(and the format toggle in `ExportCardModal.tsx`).

The percentile ruler was intentionally not added to the export card; the
dashed 50th-percentile ring in the exported radar already carries the
signature and keeps the card uncluttered.

## Profile section tabs

The profile is a long single scroll. Tabs (or a sticky section index) would
shorten it, but the full table is one of the product's differentiators and is
useful to scan end to end.

If revisited: sticky section chips on desktop only, with the full table still
rendered underneath for printing and export.

## Seasons

Only 2026/27 is available, so the season control is now a static chip rather
than a one-option dropdown. When a second season lands, restore the listbox
pattern that was removed in this pass.
