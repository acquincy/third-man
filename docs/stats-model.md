# Stats model (revamp phase 1)

The stats core lives in `src/lib/stats/`: pure functions, no I/O, covered by `npm test`.
Everything the app judges players on comes from here.

| File | What it does |
|---|---|
| `types.ts` | `PosGroup`, `PositionProfile`, `StatLine` (one player, one competition), `MatchLogEntry`, `ShotEvent`, `PlayerCtx`, `FormLine` |
| `positions.ts` | FotMob position keys → 7 groups (GK, CB, FB, CM, AM, W, ST), occurrence-weighted, with overrides |
| `fotmob.ts` | Raw FotMob player-page data → `StatLine`, match log and shots |
| `derived.ts` | npG, npxG, npShots, finishing delta, attempts behind a %, minimum-sample rates |
| `possession.ts` | Possession adjustment for defensive volume: `raw × 0.5 / (1 − possession)` |
| `catalog.ts` | Every metric (skill, direction, minimum sample) plus `ROUNDS_BY_GROUP`, `RADAR_BY_GROUP`, `HEADLINE_BY_GROUP` |
| `percentiles.ts` | Percentile rank, tiers (elite ≥ 90), dynamic minutes threshold, peer pools, role score |
| `vs.ts` | `scoreVs`: per-skill rounds, draw margin, void rounds, verdict sentence |
| `form.ts` | Last-n form and all-competition totals from the match log |
| `stories.ts` | Homepage stories: hot/cold finishers, unlucky creators, big chances missed, keepers, penalties, form |

Test fixtures in `src/lib/stats/__fixtures__/` are trimmed real FotMob data. Refresh them with
`node scripts/fotmob/capture-fixtures.mjs`.

## FotMob facts the model relies on (checked 2026-12-08)

- **Season feeds** `data.fotmob.com/stats/{league}/season/{id}/{feed}.json` are open for every competition we use.
- **Team possession** is published: `possession_percentage_team.json`, with `StatValue` as a percentage and `TeamId` (`ParticiantId` is 0).
- **Penalty goals** are the `SubStatValue` of the `goals` feed (Haaland 12 goals / 1 penalty). There is no separate player penalty-goals feed.
- **Shots include penalties** in FotMob's counts. Each penalty is worth about 0.79 xG.
- **Player pages** (`__NEXT_DATA__` → `fallback['player:{id}']`) carry:
  - positions with occurrence counts
  - about 65 recent matches across all competitions
  - main-league deep stats, keyed by `localizedTitleId`, including `non_penalty_xg`, `goals_subtitle` (penalty goals), aerials, duels, dispossessed, dribbled past and crosses
  - the shot map
- **Position keys** seen so far: `keeper_long`, `centerback`, `rightback`, `leftback`, `left_wing_back`, `centerdefensivemidfielder`, `centermidfielder`, `centerattackingmidfielder`, `rightwinger`, `leftmidfielder`, `striker`. Unknown keys fail in strict mode.
- **Signed `/api/data/*` endpoints** return 401 and are not used.

## Judgement rules in one place

- **VS scoring:**
  - Rounds are scored on per-90 / rate values only, whatever the display shows.
  - A round is a draw when the percentile gap is under 5 or the values are within 5% of each other.
  - Rate stats under their minimum sample are void.
- **Cross-position pairs:**
  - They keep their shared rounds, topped up from a common outfield set to 8.
  - Both players are ranked in one pool covering both groups.
- **Never scored:** team results (PPM, +/-, on-off), clean sheets, raw goals, G+A, ratings, cards and fouls.
- **Percentile pools:**
  - A player needs a third of his team's possible minutes to enter a pool.
  - Pools under 20 players borrow a neighbouring group and say so.
