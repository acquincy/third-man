import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, Share, X } from 'lucide-react';
import {
  buildVsRows,
  type ExportCardPayload,
  type VsRadarAxis,
} from '../lib/cardRenderer';
import { formatShortClubName } from '../lib/clubs';
import { GROUP_NAME, VS_SECTIONS, radarLabel, vsSectionOf } from '../lib/metrics';
import { posterFields } from '../lib/poster';
import { METRICS_BY_ID, RADAR_BY_GROUP, formatValue, per90, percentileIn } from '../lib/stats';
import {
  referencePoolLabel,
  scoreMatchup,
  sharedScopeKinds,
  viewForKind,
} from '../services/playerRepository';
import type { Player, ScopeKind, StatMode } from '../types/player';
import { getMinutesBreakdown } from '../lib/minutes';
import { ClubBadge } from './ClubBadge';
import { PlayerAvatar } from './PlayerAvatar';
import { CopyLinkButton, PosterCrest, PosterCutout, useCountUp } from './Poster';
import { RadarPlot, type RadarAxisPoint } from './RadarPlot';
import { Segmented } from './Segmented';

interface VsViewProps {
  allPlayers: Player[];
  /** Default views; the competition is chosen with `scope`. */
  playerA: Player;
  playerB: Player | null;
  /** League, Champions League or all competitions. */
  scope: ScopeKind;
  onSelectScope: (scope: ScopeKind) => void;
  onSelectPlayerA: (player: Player) => void;
  onSelectPlayerB: (player: Player) => void;
  onOpenProfile: (player: Player) => void;
  onExportCard: (payload: ExportCardPayload) => void;
}

interface VsMatchupProps extends Omit<VsViewProps, 'playerB'> {
  /** Both players as views of the chosen competition. */
  playerB: Player;
  /** Competitions both players have numbers in. */
  sharedScopes: ScopeKind[];
}

interface VsStatRowProps {
  label: string;
  note?: string;
  formattedA: string;
  formattedB: string;
  widthA: number;
  widthB: number;
  lead: 'A' | 'B' | 'none';
}

/** One comparison row: label in the middle, a value and a bar on each side. */
function VsStatRow({ label, note, formattedA, formattedB, widthA, widthB, lead }: VsStatRowProps) {
  const aWins = lead === 'A';
  const bWins = lead === 'B';
  // Hue is the side (A yellow, B blue); the lead shows as strength.
  const barColorA = aWins ? 'bg-signal' : 'bg-signal opacity-35';
  const barColorB = bWins ? 'bg-rival' : 'bg-rival opacity-35';
  const valColorA = aWins ? 'text-ink font-medium' : 'text-ink-3';
  const valColorB = bWins ? 'text-ink font-medium' : 'text-ink-3';

  return (
    <div className="w-full min-h-[56px] px-1 py-2.5 flex flex-col justify-center gap-1.5 md:min-h-0 md:px-2 md:grid md:grid-cols-[66px_1fr_168px_1fr_66px] md:items-center md:gap-3">
      {/* Centered Plain Metric Label (line 1 on mobile, center col on md+) */}
      <div className="text-center px-1 min-w-0 md:order-3">
        <div className="text-xs font-medium leading-snug text-ink">{label}</div>
        {note && <div className="text-meta leading-snug text-ink-4">{note}</div>}
      </div>

      {/* Line 2 on mobile: left value, left bar, right bar, right value (md:contents flattens into 5-col grid) */}
      <div className="flex items-center gap-1.5 w-full md:contents">
        <div className={`w-10 md:w-auto shrink-0 text-meta md:text-body tabular-nums md:order-1 ${valColorA}`}>
          {formattedA}
        </div>

        {/* Player A Bar (grows right-to-left) */}
        <div className="flex-1 min-w-[100px] md:min-w-0 flex justify-end md:order-2">
          <div className="w-full h-2 bg-raised rounded-l-full flex justify-end overflow-hidden">
            {widthA > 0 && (
              <div className={`h-full rounded-l-full ${barColorA}`} style={{ width: `${Math.max(4, widthA)}%` }} />
            )}
          </div>
        </div>

        {/* Player B Bar (grows left-to-right) */}
        <div className="flex-1 min-w-[100px] md:min-w-0 flex justify-start md:order-4">
          <div className="w-full h-2 bg-raised rounded-r-full flex justify-start overflow-hidden">
            {widthB > 0 && (
              <div className={`h-full rounded-r-full ${barColorB}`} style={{ width: `${Math.max(4, widthB)}%` }} />
            )}
          </div>
        </div>

        <div className={`w-10 md:w-auto shrink-0 text-right text-meta md:text-body tabular-nums md:order-5 ${valColorB}`}>
          {formattedB}
        </div>
      </div>
    </div>
  );
}

/** A plain, unscored row for the all-competitions comparison. */
function basicRow(
  label: string,
  a: number | null,
  b: number | null,
  format: 'integer' | 'decimal2',
  opts: { note?: string; lead?: boolean } = {}
): VsStatRowProps & { id: string } {
  const max = Math.max(a ?? 0, b ?? 0);
  const width = (v: number | null) => (v === null || max <= 0 ? 0 : (v / max) * 100);
  const lead = opts.lead === false || a === null || b === null || a === b ? 'none' : a > b ? 'A' : 'B';
  return {
    id: label,
    label,
    note: opts.note,
    formattedA: formatValue(a, format),
    formattedB: formatValue(b, format),
    widthA: width(a),
    widthB: width(b),
    lead,
  };
}

/** Goals plus assists per 90, once there are enough minutes for it to mean something. */
function gaPer90(player: Player): number | null {
  return player.minutes >= 270 ? per90(player.line.goals + player.line.assists, player.minutes) : null;
}

const POPOVER_VIEWPORT_MARGIN = 16;

function VsMatchupView({
  allPlayers,
  playerA,
  playerB,
  scope,
  sharedScopes,
  onSelectScope,
  onSelectPlayerA,
  onSelectPlayerB,
  onOpenProfile,
  onExportCard,
}: VsMatchupProps) {
  // All competitions has goals, assists and ratings only: shown side by side, never scored.
  const scored = scope !== 'all';
  // Per 90 is the fair default; Totals only changes the figures shown, never who wins a round.
  const [mode, setMode] = useState<StatMode>('per90');
  const [activePopover, setActivePopover] = useState<'stats' | 'radar' | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; left: number; width: number }>({
    top: 16,
    left: 16,
    width: 352,
  });

  const statsInfoButtonRef = useRef<HTMLButtonElement>(null);
  const radarInfoButtonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const isGKMatchup = playerA.roleGroup === 'GK' && playerB.roleGroup === 'GK';

  const updatePopoverPlacement = useCallback(() => {
    if (typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const mobile = vw < 640;
    setIsMobileViewport(mobile);

    const anchorEl =
      activePopover === 'stats'
        ? statsInfoButtonRef.current
        : activePopover === 'radar'
          ? radarInfoButtonRef.current
          : null;

    if (mobile || !anchorEl) return;

    const btnRect = anchorEl.getBoundingClientRect();
    const width = Math.min(352, vw - POPOVER_VIEWPORT_MARGIN * 2);
    const popHeight = popoverRef.current?.offsetHeight ?? 200;

    const idealLeft = btnRect.left;
    const clampedLeft = Math.max(
      POPOVER_VIEWPORT_MARGIN,
      Math.min(vw - width - POPOVER_VIEWPORT_MARGIN, idealLeft)
    );

    const idealTop = btnRect.bottom + 8;
    const clampedTop = Math.max(
      POPOVER_VIEWPORT_MARGIN,
      Math.min(vh - popHeight - POPOVER_VIEWPORT_MARGIN, idealTop)
    );

    setPopoverCoords({ top: clampedTop, left: clampedLeft, width });
  }, [activePopover]);

  useLayoutEffect(() => {
    if (!activePopover) return;
    updatePopoverPlacement();
    const raf = requestAnimationFrame(updatePopoverPlacement);
    return () => cancelAnimationFrame(raf);
  }, [activePopover, updatePopoverPlacement]);

  useEffect(() => {
    if (!activePopover) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        statsInfoButtonRef.current?.contains(target) ||
        radarInfoButtonRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setActivePopover(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActivePopover(null);
      }
    };
    window.addEventListener('resize', updatePopoverPlacement);
    window.addEventListener('scroll', updatePopoverPlacement, true);
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', updatePopoverPlacement);
      window.removeEventListener('scroll', updatePopoverPlacement, true);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activePopover, updatePopoverPlacement]);

  // The contest itself: rounds, score and verdict, always on per-90 / rate values.
  const { result, pool } = useMemo(() => scoreMatchup(playerA, playerB), [playerA, playerB]);
  const { score, verdict } = result;
  const decided = score.a + score.b + score.draws;
  const poolLabel = useMemo(
    () => referencePoolLabel(playerA, playerB, pool),
    [playerA, playerB, pool]
  );

  // FotMob publishes fewer Champions League stats; a round neither player has a number for is
  // left out there instead of being listed as void.
  const unpublished = useMemo(
    () =>
      new Set(
        scope === 'ucl'
          ? result.rounds.filter((r) => r.a === null && r.b === null).map((r) => r.metric.id)
          : []
      ),
    [result, scope]
  );
  const rows = useMemo(
    () => buildVsRows(playerA, playerB, result, mode).filter((row) => !unpublished.has(row.metric.id)),
    [playerA, playerB, result, mode, unpublished]
  );
  const voidShown = score.voided - unpublished.size;

  // The unscored all-competitions comparison.
  const basicSections = useMemo(() => {
    const a = playerA;
    const b = playerB;
    const season = [
      basicRow('Games', a.line.apps, b.line.apps, 'integer', { lead: false }),
      basicRow('Minutes', a.minutes, b.minutes, 'integer', { lead: false }),
      basicRow('Goals', a.line.goals, b.line.goals, 'integer'),
      basicRow('Assists', a.line.assists, b.line.assists, 'integer'),
      basicRow('Goals + assists per 90', gaPer90(a), gaPer90(b), 'decimal2'),
      basicRow('Average rating', a.line.rating, b.line.rating, 'decimal2'),
      basicRow('Player of the match', a.allx?.potm ?? null, b.allx?.potm ?? null, 'integer'),
    ];
    const form =
      a.form5 && b.form5
        ? [
            basicRow('Goals', a.form5.goals, b.form5.goals, 'integer'),
            basicRow('Assists', a.form5.assists, b.form5.assists, 'integer'),
            basicRow('Average rating', a.form5.avgRating, b.form5.avgRating, 'decimal2'),
          ]
        : [];
    return [
      { id: 'season', title: 'Season, all competitions', rows: season },
      { id: 'form', title: 'Last 5 club matches', rows: form },
    ].filter((sec) => sec.rows.length > 0);
  }, [playerA, playerB]);

  const [fieldA, fieldB] = useMemo(
    () => posterFields(playerA.squad, playerB.squad),
    [playerA.squad, playerB.squad]
  );
  const matchupKey = `${playerA.id}|${playerB.id}|${scope}`;
  const shownA = useCountUp(score.a, matchupKey);
  const shownB = useCountUp(score.b, matchupKey);

  const groupedSections = useMemo(
    () =>
      VS_SECTIONS.map((sec) => ({
        ...sec,
        rows: rows.filter((r) => vsSectionOf(r.metric) === sec.id),
      })).filter((sec) => sec.rows.length > 0),
    [rows]
  );

  // Radar: both outlines are percentiles in the same shared pool as the rounds.
  const radarPoints: RadarAxisPoint[] = useMemo(() => {
    const ids =
      playerA.roleGroup === playerB.roleGroup
        ? RADAR_BY_GROUP[playerA.roleGroup]
        : result.rounds.map((r) => r.metric.id);
    return ids
      .filter((id) => !unpublished.has(id))
      .map((id) => {
        const def = METRICS_BY_ID[id];
        return {
          id,
          shortLabel: def.short,
          label: radarLabel(def),
          pctA: percentileIn(pool, id, playerA.ctx),
          valA: '',
          pctB: percentileIn(pool, id, playerB.ctx),
          valB: '',
        };
      })
      .filter((pt) => scope !== 'ucl' || pt.pctA !== null || pt.pctB !== null);
  }, [playerA, playerB, result, pool, unpublished, scope]);

  const exportRadarAxes: VsRadarAxis[] = useMemo(
    () =>
      radarPoints.map((pt) => ({
        label: pt.label,
        pctA: pt.pctA,
        pctB: pt.pctB ?? null,
      })),
    [radarPoints]
  );

  const openShare = () =>
    onExportCard({
      kind: 'vs',
      playerA,
      playerB,
      rows,
      score,
      verdict,
      radarAxes: exportRadarAxes,
      mode,
    });

  const compatiblePool = useMemo(
    () => allPlayers.filter((p) => (isGKMatchup ? p.roleGroup === 'GK' : p.roleGroup !== 'GK')),
    [allPlayers, isGKMatchup]
  );

  // Who is still under the minutes bar, for the early-read note.
  const lowSample = scored ? [playerA, playerB].filter((p) => !p.qualified) : [];

  const sameLeague = playerA.leagueId === playerB.leagueId;
  const scopeOptions = [
    {
      value: 'league' as const,
      // Named when both play in the same covered league; otherwise each player's own league.
      label: sameLeague && sharedScopes.includes('league') ? playerA.league : 'League',
      disabled: !sharedScopes.includes('league'),
      title: sharedScopes.includes('league') ? undefined : 'Both players need league minutes in a covered league',
    },
    {
      value: 'ucl' as const,
      label: 'Champions League',
      disabled: !sharedScopes.includes('ucl'),
      title: sharedScopes.includes('ucl') ? undefined : 'Both players need Champions League minutes this season',
    },
    {
      value: 'all' as const,
      label: 'All comps',
      disabled: !sharedScopes.includes('all'),
    },
  ];

  const statsExplanation = !scored ? (
    <>
      <p className="text-xs leading-relaxed text-ink-2">
        Season totals across every club match: league, cups and Europe. Friendlies and
        internationals are left out.
      </p>
      <p className="text-xs leading-relaxed text-ink-2 mt-2">
        This view is not scored. FotMob&apos;s match logs carry goals, assists, cards and ratings,
        with no xG, passing or defensive numbers, so there is nothing fair to decide rounds on.
      </p>
    </>
  ) : (
    <>
      <p className="text-xs leading-relaxed text-ink-2">
        Each row is one round, and each round is one skill. Rounds are decided on per-90 values
        and success rates, ranked among {poolLabel}, so the winner of a round never changes when
        you switch to Totals.
      </p>
      <p className="text-xs leading-relaxed text-ink-2 mt-2">
        A round is a draw when the gap is too small to matter, and void when a player doesn&apos;t
        have enough data. Penalties, fouls, cards and team results never score. For stats
        marked fewer-is-better, the lower number wins.
      </p>
    </>
  );

  const radarExplanation = (
    <>
      <p className="text-xs leading-relaxed text-ink-2">
        The overlay puts both players&apos; profiles on one chart so you can see where each is
        stronger.
      </p>
      <p className="text-xs leading-relaxed text-ink-2 mt-2">
        Each axis shows a percentile: how a player&apos;s per-90 rate ranks among {poolLabel}.
        Both players are ranked in the same pool, and per-90 rates keep playing time from
        distorting the shape, so this chart doesn&apos;t change with the Totals / Per 90 toggle.
      </p>
      <p className="text-xs leading-relaxed text-ink-2 mt-2">
        The wider a player&apos;s outline, the stronger he is across more areas. Where the two
        outlines separate shows where one clearly leads.
      </p>
    </>
  );

  return (
    <section aria-label="VS Head-to-Head Comparison" className="space-y-6 min-w-0">
      {/* The poster: two club colour fields, two cut-outs, the scoreline between them */}
      <div className="relative bg-canvas border border-line rounded-2xl min-w-0">
        <div className="relative h-[300px] min-[430px]:h-[330px] sm:h-[400px] lg:h-[460px] overflow-hidden rounded-t-2xl [container-type:inline-size]">
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-[calc(50%+20px)] sm:w-[calc(50%+36px)] [clip-path:polygon(0_0,100%_0,calc(100%-40px)_100%,0_100%)] sm:[clip-path:polygon(0_0,100%_0,calc(100%-72px)_100%,0_100%)]"
            style={{ backgroundColor: fieldA.fill }}
          >
            <PosterCrest
              squad={playerA.squad}
              className="absolute bottom-[14%] sm:bottom-[11%] left-[31%] sm:left-[42%] -translate-x-1/2 h-[70%] sm:h-[86%] w-auto"
            />
            <PosterCutout
              player={playerA}
              ink={fieldA.ink}
              from="left"
              className="absolute bottom-[52px] sm:bottom-[64px] left-[31%] sm:left-[42%] -translate-x-1/2 h-[52%] min-[430px]:h-[54%] sm:h-[60%] lg:h-[58%] w-auto max-w-none"
            />
          </div>
          <div
            aria-hidden="true"
            className="absolute inset-y-0 right-0 w-[calc(50%+20px)] sm:w-[calc(50%+36px)] [clip-path:polygon(40px_0,100%_0,100%_100%,0_100%)] sm:[clip-path:polygon(72px_0,100%_0,100%_100%,0_100%)]"
            style={{ backgroundColor: fieldB.fill }}
          >
            <PosterCrest
              squad={playerB.squad}
              className="absolute bottom-[14%] sm:bottom-[11%] left-[69%] sm:left-[58%] -translate-x-1/2 h-[70%] sm:h-[86%] w-auto"
            />
            <PosterCutout
              player={playerB}
              ink={fieldB.ink}
              from="right"
              className="absolute bottom-[52px] sm:bottom-[64px] left-[69%] sm:left-[58%] -translate-x-1/2 h-[52%] min-[430px]:h-[54%] sm:h-[60%] lg:h-[58%] w-auto max-w-none"
            />
          </div>

          {/* The score: one number on each club field, either side of the seam.
              The seam itself is the divider, so the numbers lean with it and
              take the colour that reads on their own field. A rim in the field's
              colour keeps the digits clear where a crest runs behind them. */}
          {scored && (
          <div
            role="img"
            aria-label={`Rounds won out of ${decided}: ${playerA.lastName} ${score.a}, ${playerB.lastName} ${score.b}`}
            className="absolute left-1/2 ml-[5px] sm:ml-[9px] top-[calc(50%-38px)] sm:top-[calc(50%-50px)] -translate-x-1/2 -translate-y-1/2 grid grid-cols-2 gap-x-[0.36em] skew-x-[-8deg] select-none pointer-events-none font-score leading-none"
            // Sized from the poster's own width, so it fits a phone, a tablet or a wide screen alike
            style={{ fontSize: 'clamp(3.25rem, 15cqw, 9.5rem)' }}
          >
            <span className="text-right" style={{ color: fieldA.ink, WebkitTextStroke: `0.11em ${fieldA.fill}`, paintOrder: 'stroke fill' }}>{shownA}</span>
            <span className="text-left" style={{ color: fieldB.ink, WebkitTextStroke: `0.11em ${fieldB.fill}`, paintOrder: 'stroke fill' }}>{shownB}</span>
          </div>
          )}

          {/* Black band with the names */}
          <div className="absolute inset-x-0 bottom-0 h-[76px] sm:h-[100px] bg-canvas" />
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 px-3 sm:px-6 pb-2.5 sm:pb-4">
            <button
              type="button"
              onClick={() => onOpenProfile(playerA)}
              title={`Open ${playerA.name}'s profile`}
              className="group min-w-0 flex-1 text-left rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
            >
              <span className="block font-editorial text-title min-[430px]:text-figure sm:text-name lg:text-hero leading-[0.9] text-white truncate">
                {playerA.lastName}
              </span>
              <span className="mt-1 sm:mt-1.5 flex items-center gap-1.5 text-meta sm:text-xs text-ink-3 min-w-0">
                <span aria-hidden="true" className="size-2 shrink-0 bg-signal" />
                <ClubBadge squad={playerA.squad} size={14} />
                <span className="truncate text-ink-2">{formatShortClubName(playerA.squad)}</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenProfile(playerB)}
              title={`Open ${playerB.name}'s profile`}
              className="group min-w-0 flex-1 text-right rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
            >
              <span className="block font-editorial text-title min-[430px]:text-figure sm:text-name lg:text-hero leading-[0.9] text-white truncate">
                {playerB.lastName}
              </span>
              <span className="mt-1 sm:mt-1.5 flex items-center justify-end gap-1.5 text-meta sm:text-xs text-ink-3 min-w-0">
                <span className="truncate text-ink-2">{formatShortClubName(playerB.squad)}</span>
                <ClubBadge squad={playerB.squad} size={14} />
                <span aria-hidden="true" className="size-2 shrink-0 bg-rival" />
              </span>
            </button>
          </div>
        </div>

        {/* Player pickers sit on the fields, outside the clipped area so their menus can open */}
        <div className="absolute top-2.5 sm:top-3 left-2.5 sm:left-3 z-10">
          <PlayerCombobox
            ariaLabel="Select first player"
            selected={playerA}
            players={compatiblePool}
            allPlayers={allPlayers}
            isGKMatchup={isGKMatchup}
            onSelect={onSelectPlayerA}
            align="left"
          />
        </div>
        <div className="absolute top-2.5 sm:top-3 right-2.5 sm:right-3 z-10">
          <PlayerCombobox
            ariaLabel="Select second player"
            selected={playerB}
            players={compatiblePool}
            allPlayers={allPlayers}
            isGKMatchup={isGKMatchup}
            onSelect={onSelectPlayerB}
            align="right"
          />
        </div>

        {/* The result, and the two ways to pass it on */}
        <div className="border-t border-line px-4 sm:px-6 py-4 sm:py-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="min-w-0 text-center md:text-left">
            <div className="mb-3.5 flex justify-center md:justify-start">
              <Segmented
                ariaLabel="Competition"
                value={scope}
                onChange={onSelectScope}
                options={scopeOptions}
              />
            </div>
            {scored ? (
              <>
                <p className="font-editorial text-figure min-[430px]:text-name leading-[0.95] text-signal">
                  {verdict.headline}
                </p>
                <p className="mt-2 text-body text-ink-2 leading-snug">{verdict.line}</p>
                <p className="mt-1 text-xs text-ink-4">
                  {scope === 'ucl' && 'Champions League · '}
                  {verdict.detail}
                  {voidShown > 0 && `, ${voidShown} void`}
                </p>
              </>
            ) : (
              <>
                <p className="font-editorial text-figure min-[430px]:text-name leading-[0.95] text-ink">
                  All competitions
                </p>
                <p className="mt-2 text-body text-ink-2 leading-snug">
                  Goals, assists and ratings across every club match, side by side.
                </p>
                <p className="mt-1 text-xs text-ink-4">Not scored: there is no xG in all competitions.</p>
              </>
            )}
            {lowSample.length > 0 && (
              <p className="mt-2 inline-flex flex-wrap items-center justify-center md:justify-start gap-x-2 gap-y-1 text-xs text-ink-3">
                <span className="inline-flex items-center h-5 px-2 rounded-full border border-line-strong text-meta font-medium text-ink-2">
                  Low sample
                </span>
                <span>
                  {lowSample
                    .map((p) => `${p.lastName} ${p.minutes.toLocaleString('en-US')} of ${p.minMinutes.toLocaleString('en-US')} min`)
                    .join(' · ')}
                </span>
              </p>
            )}
          </div>
          <div className="flex items-center justify-center gap-2 shrink-0">
            {scored && (
              <button
                type="button"
                onClick={openShare}
                aria-label="Share this result"
                title="Share this result"
                className="inline-flex items-center justify-center size-11 shrink-0 text-signal-ink bg-ink hover:bg-white rounded-lg transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
              >
                <Share className="w-[18px] h-[18px]" strokeWidth={2} />
              </button>
            )}
            <CopyLinkButton />
          </div>
        </div>

        {isGKMatchup && (
          <p className="px-4 pb-4 text-xs text-ink-4 text-center">
            Goalkeepers can only be compared with goalkeepers
          </p>
        )}
      </div>

      {/* Main Comparison Card + Dual Radar Overlay (Mobile order: Comparison card -> Radar) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0">
        {/* Head-to-Head Comparison Card */}
        <div className={`${scored ? 'lg:col-span-7' : 'lg:col-span-12'} bg-surface border border-line rounded-2xl py-5 sm:py-6 px-2 sm:px-4 min-w-0`}>
          {/* Card Header with "?" Popover + Totals / Per 90 Toggle */}
          <div className="px-2 pb-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 sm:gap-2">
              <h2 className="text-title font-medium text-ink">Head-to-head stats</h2>
              <button
                ref={statsInfoButtonRef}
                type="button"
                onClick={() =>
                  setActivePopover((prev) => (prev === 'stats' ? null : 'stats'))
                }
                aria-expanded={activePopover === 'stats'}
                aria-label="How head-to-head comparison works"
                className="group min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1 rounded-md inline-flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
              >
                <span
                  aria-hidden="true"
                  className="w-4 h-4 rounded-full bg-ink-4 group-hover:bg-ink text-sunken text-meta font-semibold inline-flex items-center justify-center leading-none transition-colors duration-150"
                >
                  ?
                </span>
              </button>
            </div>

            {/* Totals / Per 90 Toggle */}
            <div
              hidden={!scored}
              className="inline-flex items-center gap-1 p-1 bg-sunken border border-line rounded-lg h-11 sm:h-9 shrink-0"
              role="group"
              aria-label="Comparison stat display mode"
            >
              <button
                type="button"
                onClick={() => setMode('total')}
                className={`px-3 h-9 sm:h-7 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
                  mode === 'total'
                    ? 'bg-raised text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                    : 'text-ink-3 hover:text-ink'
                }`}
              >
                Totals
              </button>
              <button
                type="button"
                onClick={() => setMode('per90')}
                className={`px-3 h-9 sm:h-7 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
                  mode === 'per90'
                    ? 'bg-raised text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                    : 'text-ink-3 hover:text-ink'
                }`}
              >
                Per 90
              </button>
            </div>
          </div>

          {/* All competitions: plain rows, nothing scored */}
          {!scored && (
            <div className="divide-y divide-line">
              {basicSections.map((sec) => (
                <div key={sec.id} className="py-4 first:pt-3 last:pb-1">
                  <div className="px-2 pb-2">
                    <h3 className="label-quiet text-ink-4">{sec.title}</h3>
                  </div>
                  <div>
                    {sec.rows.map(({ id, ...row }) => (
                      <VsStatRow key={id} {...row} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Grouped Stat Sections (identical non-interactive rows) */}
          <div className="divide-y divide-line" hidden={!scored}>
            {groupedSections.map((sec) => (
              <div key={sec.id} className="py-4 first:pt-3 last:pb-1">
                <div className="px-2 pb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="label-quiet text-ink-4">
                    {sec.title}
                  </h3>

                </div>

                <div>
                  {sec.rows.map((row) => (
                    <VsStatRow
                      key={row.metric.id}
                      label={row.plainLabel}
                      note={
                        row.outcome === 'draw'
                          ? 'Too close to call'
                          : row.outcome === 'void'
                            ? 'Not enough data'
                            : row.metric.lowerIsBetter
                              ? 'Fewer is better'
                              : undefined
                      }
                      formattedA={row.formattedA}
                      formattedB={row.formattedB}
                      widthA={row.widthA}
                      widthB={row.widthB}
                      lead={row.winner}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* What the rounds were ranked against, and any caveats */}
          <div className="mx-2 mt-3 pt-3 border-t border-line text-xs text-ink-3 space-y-1">
            {!scored && (
              <p>
                Club matches in every competition; friendlies and internationals are left out.
                {(playerA.allx?.truncated || playerB.allx?.truncated) &&
                  ' FotMob caps the match log, so early-season matches may be missing.'}
              </p>
            )}
            {scored && (
              <p>
                Rounds ranked among {pool.size.toLocaleString('en-US')} {poolLabel}.
              </p>
            )}
            {scope === 'ucl' && unpublished.size > 0 && (
              <p>
                Champions League · {decided} {decided === 1 ? 'round' : 'rounds'}. FotMob publishes
                fewer Champions League stats, so {unpublished.size}{' '}
                {unpublished.size === 1 ? 'round is' : 'rounds are'} left out.
              </p>
            )}
            {scored && verdict.crossPosition && (
              <p>
                Different positions: {playerA.lastName} ({GROUP_NAME[playerA.roleGroup].toLowerCase()}) vs{' '}
                {playerB.lastName} ({GROUP_NAME[playerB.roleGroup].toLowerCase()}), judged on the
                skills both are measured on.
              </p>
            )}
            {scope === 'league' && playerA.leagueId !== playerB.leagueId && (verdict.crossLeague || playerA.leagueTier === 'other') && (
              <p>Different leagues: the numbers are not adjusted for league strength.</p>
            )}
          </div>
        </div>

        {/* Dual Profile Overlay Radar */}
        {scored && radarPoints.length >= 3 && (
        <div className="lg:col-span-5 lg:sticky lg:top-20 bg-surface border border-line rounded-2xl p-4 sm:p-6 flex flex-col justify-between min-w-0">
          <div className="pb-3 border-b border-line mb-3 flex items-center justify-between gap-3">
            <h2 className="text-title font-medium text-ink">Dual profile overlay</h2>
            <button
              ref={radarInfoButtonRef}
              type="button"
              onClick={() =>
                setActivePopover((prev) => (prev === 'radar' ? null : 'radar'))
              }
              aria-expanded={activePopover === 'radar'}
              aria-label="Explain dual profile overlay"
              className="group min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 -my-2 -mr-2 sm:my-0 sm:-mr-1 p-1 rounded-md inline-flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
            >
              <span
                aria-hidden="true"
                className="w-4 h-4 rounded-full bg-ink-4 group-hover:bg-ink text-sunken text-meta font-semibold inline-flex items-center justify-center leading-none transition-colors duration-150"
              >
                ?
              </span>
            </button>
          </div>

          <RadarPlot
            points={radarPoints}
            nameA={playerA.lastName}
            nameB={playerB.lastName}
            usePlainLabels
            interactive={false}
            showLegend
          />
        </div>
        )}
      </div>

      {/* Portal Popover / Mobile Centered Modal for "?" Explanations */}
      {activePopover &&
        typeof document !== 'undefined' &&
        createPortal(
          isMobileViewport ? (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-scrim/70"
              onClick={() => setActivePopover(null)}
              role="dialog"
              aria-modal="true"
              aria-label={
                activePopover === 'radar'
                  ? 'Dual profile overlay explanation'
                  : 'How head-to-head comparison works'
              }
            >
              <div
                ref={popoverRef}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-[90vw] sm:max-w-sm rounded-2xl bg-overlay border border-line-strong p-5 shadow-[0_18px_42px_rgba(0,0,0,0.68)] text-left"
              >
                <div className="flex items-start justify-between gap-3 mb-2.5">
                  <h3 className="text-body font-semibold text-ink">
                    {activePopover === 'radar' ? 'Dual profile overlay' : 'How to read this'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActivePopover(null)}
                    aria-label="Close explanation"
                    className="w-11 h-11 sm:w-7 sm:h-7 -mt-2 -mr-2 sm:-mt-1 sm:-mr-1 rounded-lg border border-line-strong bg-surface hover:bg-hover text-ink-3 hover:text-ink inline-flex items-center justify-center transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                  >
                    <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" strokeWidth={1.75} />
                  </button>
                </div>
                {activePopover === 'radar' ? radarExplanation : statsExplanation}
              </div>
            </div>
          ) : (
            <div
              ref={popoverRef}
              role="dialog"
              aria-label={
                activePopover === 'radar'
                  ? 'Dual profile overlay explanation'
                  : 'How head-to-head comparison works'
              }
              style={{
                top: `${popoverCoords.top}px`,
                left: `${popoverCoords.left}px`,
                width: `${popoverCoords.width}px`,
              }}
              className="fixed z-50 rounded-2xl bg-overlay border border-line-strong p-5 shadow-[0_18px_42px_rgba(0,0,0,0.68)] text-left"
            >
              <div className="flex items-start justify-between gap-3 mb-2.5">
                <h3 className="text-body font-semibold text-ink">
                  {activePopover === 'radar' ? 'Dual profile overlay' : 'How to read this'}
                </h3>
                <button
                  type="button"
                  onClick={() => setActivePopover(null)}
                  aria-label="Close explanation"
                  className="w-7 h-7 -mt-1 -mr-1 rounded-lg border border-line-strong bg-surface hover:bg-hover text-ink-3 hover:text-ink inline-flex items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>
              {activePopover === 'radar' ? radarExplanation : statsExplanation}
            </div>
          ),
          document.body
        )}
    </section>
  );
}

export function VsView(props: VsViewProps) {
  const { allPlayers, playerA, playerB, onSelectPlayerB } = props;
  const mismatched =
    playerB !== null && (playerA.roleGroup === 'GK') !== (playerB.roleGroup === 'GK');

  // A goalkeeper can't face an outfield player: swap in a compatible opponent.
  useEffect(() => {
    if (!mismatched) return;
    const isAGK = playerA.roleGroup === 'GK';
    const fits = (p: Player) => p.id !== playerA.id && (p.roleGroup === 'GK') === isAGK;
    const compatible =
      allPlayers.find((p) => fits(p) && p.qualified && p.leagueId === playerA.leagueId) ||
      allPlayers.find((p) => fits(p) && p.qualified) ||
      allPlayers.find(fits);
    if (compatible) onSelectPlayerB(compatible);
  }, [mismatched, playerA, allPlayers, onSelectPlayerB]);

  // Both players in the chosen competition. App resolves `scope` to one both players have.
  const viewA = (playerB && viewForKind(playerA, props.scope)) || playerA;
  const viewB = playerB ? (viewForKind(playerB, props.scope) ?? playerB) : null;
  const sharedScopes = useMemo(
    () => (playerB ? sharedScopeKinds(playerA, playerB) : []),
    [playerA, playerB]
  );

  if (!playerB || !viewB || mismatched) {
    return (
      <VsOpponentPicker
        allPlayers={props.allPlayers}
        playerA={props.playerA}
        onSelectPlayerA={props.onSelectPlayerA}
        onSelectPlayerB={props.onSelectPlayerB}
        onOpenProfile={props.onOpenProfile}
      />
    );
  }

  return <VsMatchupView {...props} playerA={viewA} playerB={viewB} sharedScopes={sharedScopes} />;
}

/**
 * Half-filled VS state: player A is locked in, slot B waits for a pick.
 * Reached from the profile Compare action and from a cleared opponent.
 */
function VsOpponentPicker({
  allPlayers,
  playerA,
  onSelectPlayerA,
  onSelectPlayerB,
  onOpenProfile,
}: {
  allPlayers: Player[];
  playerA: Player;
  onSelectPlayerA: (player: Player) => void;
  onSelectPlayerB: (player: Player) => void;
  onOpenProfile: (player: Player) => void;
}) {
  const isGK = playerA.roleGroup === 'GK';
  const compatiblePool = useMemo(
    () => allPlayers.filter((p) => (isGK ? p.roleGroup === 'GK' : p.roleGroup !== 'GK')),
    [allPlayers, isGK]
  );
  const opponentPool = useMemo(
    () => compatiblePool.filter((p) => p.id !== playerA.id),
    [compatiblePool, playerA.id]
  );
  const minutesA = useMemo(() => getMinutesBreakdown(playerA), [playerA]);

  return (
    <section aria-label="VS Head-to-Head Comparison" className="space-y-6 min-w-0">
      {/* Dual Player Selector: A filled, B open */}
      <div className="bg-surface border border-line rounded-2xl p-4 sm:p-6 min-w-0">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2.5 sm:gap-4 md:gap-5 items-start md:items-center">
          {/* Player A Selector & Identity */}
          <div className="min-w-0 space-y-2.5 sm:space-y-3">
            <PlayerCombobox
              ariaLabel="Select first player"
              selected={playerA}
              players={compatiblePool}
              allPlayers={allPlayers}
              isGKMatchup={isGK}
              onSelect={onSelectPlayerA}
              align="left"
            />
            <div className="pt-0.5 sm:pt-1 min-w-0">
              <button
                type="button"
                onClick={() => onOpenProfile(playerA)}
                className="text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 rounded-md max-w-full"
              >
                <div className="flex mb-2 sm:mb-3">
                  <PlayerAvatar player={playerA} size={56} className="sm:hidden" />
                  <span className="hidden sm:contents"><PlayerAvatar player={playerA} size={88} /></span>
                </div>
                <div className="label-quiet text-ink-3 truncate mb-0.5">
                  {playerA.firstName || ' '}
                </div>
                <div className="font-editorial text-title min-[430px]:text-figure md:text-name text-ink group-hover:text-white transition-colors duration-150 leading-[0.95] break-words">
                  {playerA.lastName}
                </div>
              </button>
              <div className="text-meta sm:text-xs text-ink-3 mt-1.5 sm:mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <ClubBadge squad={playerA.squad} size={16} />
                <span className="text-ink font-medium">
                  {formatShortClubName(playerA.squad)}
                </span>
                <span className="hidden sm:inline">·</span>
                <span className="hidden sm:inline">{playerA.league}</span>
                <span>·</span>
                <span className="">{playerA.roleGroup}</span>
              </div>

              <div className="mt-2.5 sm:mt-3 w-full md:max-w-[240px]">
                <div className="text-meta text-ink-4 tabular-nums truncate">
                  {playerA.minutes.toLocaleString('en-US')} /{' '}
                  {minutesA.totalPossible.toLocaleString('en-US')} min
                </div>
                <div className="mt-1.5 w-full h-1.5 bg-raised rounded-full overflow-hidden">
                  <div
                    className="h-full bg-neutral-bar rounded-full"
                    style={{ width: `${minutesA.fillPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Static VS Mark */}
          <div className="flex items-center justify-center self-center pt-6 md:pt-0 px-0.5">
            <div
              aria-hidden="true"
              className="font-editorial text-figure sm:text-name leading-none text-ink-3 select-none text-center"
            >
              VS
            </div>
          </div>

          {/* Player B Empty Slot */}
          <div className="min-w-0 space-y-2.5 sm:space-y-3 text-right">
            <PlayerCombobox
              ariaLabel="Select second player"
              selected={null}
              placeholder="Select player"
              players={opponentPool}
              allPlayers={allPlayers}
              isGKMatchup={isGK}
              onSelect={onSelectPlayerB}
              align="right"
            />
            <div className="pt-0.5 sm:pt-1 min-w-0">
              <p className="font-editorial text-figure sm:text-name text-ink-4 leading-tight">
                Opponent
              </p>
              <p className="text-meta sm:text-xs text-ink-4 mt-1.5 sm:mt-2 leading-relaxed">
                Choose {isGK ? 'a goalkeeper' : `a ${GROUP_NAME[playerA.roleGroup].toLowerCase()} or any outfield player`} to compare.
              </p>
            </div>
          </div>
        </div>

        {isGK && (
          <p className="mt-4 pt-3 border-t border-line-soft text-xs text-ink-4 text-center">
            Goalkeepers can only be compared with goalkeepers
          </p>
        )}
      </div>

      {/* Prompt until the matchup is complete */}
      <div className="bg-surface border border-line rounded-2xl px-6 py-12 sm:py-16 text-center">
        <p className="text-body font-medium text-ink">Choose an opponent</p>
        <p className="text-xs text-ink-3 mt-1.5 max-w-sm mx-auto leading-relaxed">
          Pick a second player above to unlock the head-to-head stats, the radar overlay and
          the shareable card.
        </p>
      </div>
    </section>
  );
}

interface PlayerComboboxProps {
  ariaLabel: string;
  selected: Player | null;
  players: Player[];
  allPlayers: Player[];
  isGKMatchup: boolean;
  onSelect: (player: Player) => void;
  align: 'left' | 'right';
  placeholder?: string;
}

function PlayerCombobox({
  ariaLabel,
  selected,
  players,
  allPlayers,
  isGKMatchup,
  onSelect,
  align,
  placeholder = 'Select player',
}: PlayerComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const trimmedQuery = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    if (!trimmedQuery) {
      // Suggestions come from the big five; typing searches every league.
      return players
        .filter((p) => p.qualified && p.leagueTier === 'big5')
        .sort((a, b) =>
          isGKMatchup
            ? (b.line.saves ?? 0) - (a.line.saves ?? 0)
            : b.line.goals + b.line.assists - (a.line.goals + a.line.assists)
        )
        .slice(0, 12);
    }
    return players
      .filter((p) =>
        `${p.name} ${p.squad} ${p.league} ${p.roleGroup}`.toLowerCase().includes(trimmedQuery)
      )
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 14);
  }, [players, trimmedQuery, isGKMatchup]);

  const hiddenGKMatch = useMemo(() => {
    if (!trimmedQuery || isGKMatchup) return false;
    return allPlayers.some(
      (p) =>
        p.roleGroup === 'GK' &&
        `${p.name} ${p.squad} ${p.league} ${p.roleGroup}`.toLowerCase().includes(trimmedQuery)
    );
  }, [allPlayers, trimmedQuery, isGKMatchup]);

  return (
    <div ref={containerRef} className="relative min-w-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`h-11 sm:h-8 flex items-center gap-1.5 text-xs transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
          selected
            ? `pl-3 pr-2.5 rounded-full bg-black/60 backdrop-blur-md ring-1 ring-inset ring-white/15 text-white/90 hover:bg-black/75 hover:text-white hover:ring-white/30 ${align === 'right' ? 'ml-auto' : ''}`
            : 'w-full justify-between px-3 rounded-lg bg-sunken border border-dashed border-line-strong hover:border-line-hover text-ink-3'
        }`}
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        <span className="font-medium truncate min-w-0 text-left">
          {selected ? 'Change player' : placeholder}
        </span>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} strokeWidth={1.75} />
      </button>

      {open && (
        <div
          className={`absolute z-40 mt-1.5 w-[min(280px,calc(100vw-4rem))] sm:w-full sm:min-w-[280px] bg-surface border border-line rounded-xl shadow-[0_8px_24px_rgba(0,0,0,0.45)] overflow-hidden text-left ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-center gap-2 px-3 py-2.5 border-b border-line">
            <Search className="w-4 h-4 text-ink-4 shrink-0" strokeWidth={1.5} />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isGKMatchup ? 'Filter goalkeepers' : 'Filter outfield players'}
              className="w-full bg-transparent text-base sm:text-xs text-ink placeholder-ink-4 focus:outline-none"
            />
          </div>
          <div className="max-h-64 overflow-y-auto divide-y divide-line-soft">
            {filtered.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-ink-3">
                {hiddenGKMatch
                  ? 'Goalkeepers can only be compared with goalkeepers'
                  : 'No matching players'}
              </div>
            ) : (
              <>
                {filtered.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelect(p);
                      setOpen(false);
                    }}
                    className={`w-full min-h-[48px] sm:min-h-0 px-3 py-2.5 flex items-center gap-2.5 text-left hover:bg-raised transition-colors duration-150 ${
                      p.id === selected?.id ? 'bg-raised' : ''
                    }`}
                  >
                    <PlayerAvatar player={p} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-medium text-ink truncate">{p.name}</span>
                      <span className="block text-xs text-ink-3 truncate">
                        {formatShortClubName(p.squad)} · {p.roleGroup}
                      </span>
                    </span>
                  </button>
                ))}
                {(isGKMatchup || hiddenGKMatch) && (
                  <div className="px-3 py-2 text-meta text-ink-4 bg-sunken">
                    Goalkeepers can only be compared with goalkeepers
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
