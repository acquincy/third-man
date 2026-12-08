# Third Man — viral design plan

> **Status, 8 December 2026.** The plan below shipped (player addresses, links in the share
> text, a vertical format, a loud verdict). The revamp then changed what the shared picture
> is. The current direction is in [`design-system.md`](design-system.md).
>
> Changed since: the share cards are no longer posters with slanted club fields. They are the
> season cards from the page: two cards, the score and the verdict sentence for a
> head-to-head; one card, the claim and the strengths for a profile. The post text carries the
> verdict sentence. The home page leads with one debate whose score stays face down until
> tapped, the "withhold enough that the reader opens it" idea from the references below.

Date: 6 December 2026, branch `redesign/stats-ui`. Follows
`design-unslop-plan.md`, which made the app clean. This plan makes it loud
where it counts and makes every share bring someone back.

Method: the "moments" and "signature" passes of the `unslop` skill in this
repo (by Damir Sokolovsky, CC BY 4.0), plus the reference set below.

## Diagnosis

The redesign is tidy, but nothing in it is built to be passed on.

1. **A shared link opens nothing.** The URL is `/vs` or `/profile` for every
   player. Someone who receives a link lands on Mbappé, whoever was sent.
2. **The share text has no link.** "Made with Third Man" with no way back.
3. **The cards are dashboards.** Panels, a radar, small names. In a feed they
   read as a screenshot of a tool. Nobody stops for a screenshot of a tool.
4. **The verdict is polite.** "Raphinha leads 11 of 19 stats" is a caption.
   Fans share a result, a side and a provocation.
5. **Share is a 36px icon.** The one action the product wants is the least
   visible control on the screen.
6. **No vertical format.** Stories, Status and TikTok are 9:16. We export
   16:9 and 4:5 only.

## References

What gets shared in football, and what each one teaches:

- **Fight posters and the "tale of the tape".** Two faces, two colours, one
  number in the middle, five rows of facts. Read in under a second.
- **Broadcast full-time graphics.** Club colour fields, black name plates,
  condensed caps. Fans already trust this visual language.
- **Year-in-review cards (Spotify Wrapped and its copies).** One claim per
  card, huge type, flat colour, the product's address on every card.
- **Fantasy and ratings cards.** One object per player that people collect and
  compare. We do not invent a rating; we use the player's real best
  percentile as the claim.
- **Daily game result grids.** The share is the invitation: it shows a result
  and withholds enough that the reader opens the link.

## Direction

- **Character.** Partisan, exact, printed. Unchanged, but turned up: this is
  the back page, not the stats annex.
- **The poster.** One visual object used three ways: head-to-head hero in the
  app, the export card, and the teaser on the home page. Two slanted club
  colour fields, two cut-out players, black name plates, the scoreline on a
  black slab between them.
- **The claim.** Every profile leads with the player's single best real
  ranking, written as a headline: "Top 4% of forwards for shots".
- **The loop.** Every share carries a link that opens exactly that player or
  matchup, and the address is printed on the card itself.

Colour rule change: club colours were limited to the avatar ring and one
stripe. They now own the poster fields, because fans share their colours.
Yellow and blue keep their jobs inside the stats (player A, player B). The
rest of the interface stays graphite.

## Plan

Each phase leaves the app shippable. Data layer, stats engine, CSV adapter,
headshots and club tables are not changed.

1. **Deep links.** `/profile/<player>` and `/vs/<a>-vs-<b>`, kept in sync as
   players change, resolved on load, back and forward working. Slugs come
   from the player name, with the club added only when two players share a
   name. (`App.tsx`, new `lib/playerLinks.ts`)
2. **Poster cards.** Redraw both export cards as posters and add a 9:16 story
   format. Head-to-head: colour fields, cut-outs, name plates, scoreline
   slab, result headline, six "tale of the tape" rows. Profile: one colour
   field, cut-out, the claim, three figures, top five rankings with the
   halfway line. The page address is printed in the footer of every card.
   (`lib/cardRenderer.ts`, `ExportCardModal.tsx`)
3. **Head-to-head hero.** The same poster, live: colour fields, large
   cut-outs, the scoreline counting up when the matchup changes, a result
   headline, a full-size Share button and a Copy link button.
   (`VsView.tsx`, new `components/PosterSide.tsx`)
4. **Profile hero.** Colour field and large cut-out, the claim as the
   headline, Share as the primary action beside Compare. (`ProfileView.tsx`)
5. **Share flow.** Share text carries the deep link and the result. System
   share sheet on phones gets image, text and link together. "Copy link"
   everywhere a card can be shared. (`ExportCardModal.tsx`)
6. **Home teaser.** "Today's argument": one curated matchup as a poster with
   the score withheld, rotating daily, opening the head-to-head.
   (`IndexView.tsx`)

## Not in this pass

- **Link previews.** A pasted link still shows the generic site preview,
  because the app is a static single-page build. Per-link preview images need
  a server or edge function that renders the card for crawlers. This is the
  single largest remaining win for sharing.
- **Voting ("pick a side").** Needs new tables and abuse handling.
- **Hosting.** Deep links need the host to serve `index.html` for unknown
  paths. Vite's dev and preview servers already do.
