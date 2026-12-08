# Visual polish — parked ideas

These were considered during the visual-polish pass and deliberately left out of
the current scope. Each one has a low-friction hook if it is picked up later.

## Serif display face

The display face is Big Shoulders Display (since the December 2026 revamp; see
`design-system.md`), used only for player names, scores, headlines and the page title. Everything else, figures included, is Inter with tabular
numerals; mono is kept for keycaps. A serif display face would give the
masthead a more editorial voice, but it fights the scoreboard voice.

Hook: `.font-editorial` in `src/index.css` sets the display face. Point it at
a serif (and load the weight in `index.html`) to try the direction without
touching component markup.

## Rules instead of cards

Done on the home page: the "In form" list is one surface split by hairlines. (The
"League leaders" band this note first described was replaced by the leaderboards in
the December 2026 revamp.) The percentile table and radar keep
their cards, because the app has three dense views and cards keep the scan
paths clear.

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

The export card is flat (see `docs/design-unslop-plan.md`). The halfway line
appears on it twice: the dashed median ring in the radar and a dashed line
through the profile card's percentile bars. The optional background is a
hairline grid, toggled in the export dialog.

## Profile section tabs

The profile is a long single scroll. Tabs (or a sticky section index) would
shorten it, but the full table is one of the product's differentiators and is
useful to scan end to end.

If revisited: sticky section chips on desktop only, with the full table still
rendered underneath for printing and export.

## Seasons

Only 2026/27 is available, so the season is shown as quiet text beside the page title rather
than a one-option dropdown. When a second season lands, restore the listbox
pattern that was removed in this pass.
