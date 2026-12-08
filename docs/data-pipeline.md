# Data pipeline

FotMob is the only data source. The site's player data is static JSON, rebuilt daily by
`.github/workflows/build-deploy.yml` and published with the site to GitHub Pages.

```
FotMob season feeds (10 comps) ─┐
FotMob player pages (cached,    ├─► scripts/fotmob/build.mjs ─► public/data/2026-27/index.json
  re-fetched when minutes move) ┘            │                 └► public/data/2026-27/players/{id}.json
                                             └─► scripts/headshots/build.mjs ─► public/headshots/{id}.webp
```

| Command | What it does |
|---|---|
| `npm run data:build` | Full incremental build: feeds, changed player pages, index, detail files, headshots. Needs ffmpeg. |
| `npm run data:pull` | Downloads the published JSON from the live site instead (`-- --headshots` also fetches missing photos). |
| `npx tsx scripts/fotmob/build.mjs --limit=50` | Quick development build of 50 players. `--offline` uses cached pages only; `--force` re-fetches all. |

`public/data/` and `scripts/fotmob/.cache/` are gitignored. The report of the last build is
`scripts/fotmob/report-v2.json`.

## Competitions

Premier League 47, LaLiga 87, Bundesliga 54, Serie A 55, Ligue 1 53, Champions League 42,
Liga Portugal 61, Eredivisie 57, Saudi Pro League 536, MLS 130 (calendar season `2026`).
The season id is read from each league's FotMob stats page, and the build stops if the page
is showing another season.

## Where each number comes from

- **League lines:**
  - Player page (`firstSeasonStats`), when that block is for the same league and season. The page leaves out zero-valued items, so a missing count inside a published group is stored as 0. Percentages with no attempts stay `null`.
  - Season feeds fill what the page lacks: big chances missed, and the rating when the page has none.
  - A league the page doesn't cover (a mid-season move) gets a feeds-only line.
- **UCL line:** season feeds only. There is no npxG, aerials, duels, crosses or dispossessions, so those are `null` and the matching rounds are void.
- **All competitions:** the page's match log for this season, club matches only (national and youth national teams are dropped). It holds basic stats only.
- **Match log:** every match of the season is kept in `players/{id}.json`, internationals included, each flagged with `intl`. The form strip shows club matches unless internationals are switched on.
- **Minutes and appearances** always come from `mins_played`, so every line agrees with the feeds.
- **Team possession and team matches** come from `possession_percentage_team` (`teamPoss` 0..1, `teamMatches`).

Feed meanings (which value is a total and which is per 90) are listed at the top of
`FEED_FIELDS` in `scripts/fotmob/build.mjs`.
- Feeds only list players with a non-zero value.
- Per-90 feeds also leave out players under a cut-off of **matches played** (half the team's games). Below the cut-off a number is `null` (not published); above it, a missing player is a real zero.
- Some numbers are only published per 90 (passes, long balls, dribbles, possession won in the final third, fouls, shots, shots on target). Feeds-only lines turn them back into totals with `round(rate × minutes / 90)`. Shots and shots on target are pinned down by the conversion and accuracy percentages.
- Each build checks the feeds-only reconstruction against the page for every player with both (`checks.feedsVsPage` in the report). On 2026-12-08 every field agreed for 99.4%+ of players.

## Positions

`resolvePositionProfile` (strict) on the page's position counts, with
`scripts/fotmob/position-overrides.json` (keyed by FotMob id) always winning. An unknown FotMob
position key fails the build and prints the key histogram. A player whose page lists no
positions falls back to the group most players share with their numeric lineup position in the
feeds (`source: 'fallback'`).

## Incremental fetching

Pages are cached gzipped in `scripts/fotmob/.cache/players/`. A player is re-fetched only when
their minutes in any competition changed or the copy is more than 7 days old. If a re-fetch
fails, the cached copy is used and the report lists it. Requests run 4 at a time with a 120 ms
gap. The signed `/api/data/*` endpoints are never used.

## The build fails when

- a competition's season or minutes feed can't be resolved
- an unknown position key appears
- page coverage of players with minutes is under 98%
- a spot check fails: Saka must be W, van Dijk CB, Hakimi FB

It writes the report first. CI then skips the deploy, so the live site keeps the previous day's data.

## Output shapes

`IndexPayload`, `PlayerIndexEntry` and `PlayerDetail` are documented in the header of
`scripts/fotmob/build.mjs`.
- Each `StatLine` is column-packed: an array in `statCols` order, with `comp` taken from its key under `lines`.
- Match logs and shots in the detail files are packed the same way, as `{ cols, rows }`.

## Headshots

Files are named by FotMob id (`public/headshots/{id}.webp`). About 2,300 are committed: photos
from the league and club sites, renamed to FotMob ids. New players get FotMob's photo on the
next build. Downloaded photos are not committed; CI keeps them in its cache.

## How the app reads it

`src/services/playerRepository.ts` fetches `index.json` once. A `Player` object is one player
in one competition:

- **Default view:** the league line. A player with no league line (a club outside the covered
  leagues) defaults to the Champions League line.
- **Other views:** `viewIn(player, comp)` gives the same player in another competition
  (`ucl`, `all`, or a second league line after a move).
- **Pools:** the big five together, each other league on its own (with an option to rank
  against the big five), and the Champions League on its own with a lower minutes bar
  (180 to 600). All competitions is never ranked or scored.
- **Addresses:** a competition other than the default rides in the query, for example
  `/profile/lamine-yamal?scope=ucl` or `/vs/a-vs-b?scope=all`.

Peer pools, percentiles and VS scores are computed in the browser by `src/lib/stats`.
`players/{id}.json` is fetched when a profile needs the match log (the form strip).
