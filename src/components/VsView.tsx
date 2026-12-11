import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, Share } from 'lucide-react';
import { buildVsRows, type ExportCardPayload, type VsComparisonRow, type VsRadarAxis } from '../lib/cardRenderer';
import { formatShortClubName } from '../lib/clubs';
import {
  DISPLAY_METRICS,
  GROUP_NAME,
  formatMetric,
  metricLabel,
  metricValue,
  profileSections,
  radarLabel,
} from '../lib/metrics';
import { METRICS_BY_ID, RADAR_BY_GROUP, formatValue, per90, percentileIn, type MetricDef } from '../lib/stats';
import {
  cardFor,
  scoreMatchup,
  sharedScopeKinds,
  viewForKind,
} from '../services/playerRepository';
import type { Player, ScopeKind, StatMode } from '../types/player';
import { InfoPopover } from './InfoPopover';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerCard } from './PlayerCard';
import { CopyLinkButton } from './Poster';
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

/** The rounds, the verdict and the share card are always judged per 90. */
const MODE: StatMode = 'per90';

interface TugBarProps {
  /** How much each side has; the bigger one gets the longer bar. */
  a: number;
  b: number;
  /** Taller, for the overall bar at the top. */
  size?: 'row' | 'hero';
}

/**
 * Two bars that meet in the middle: each grows out from the centre line, and the side with
 * more fills its half. The trailing side keeps its colour, dimmed.
 */
function TugBar({ a, b, size = 'row' }: TugBarProps) {
  const max = Math.max(a, b);
  const widthA = max > 0 ? (a / max) * 100 : 0;
  const widthB = max > 0 ? (b / max) * 100 : 0;
  const height = size === 'hero' ? 'h-3.5' : 'h-2.5';
  return (
    <div aria-hidden="true" className={`flex w-full ${height}`}>
      <div className="flex-1 flex justify-end bg-raised rounded-l-full overflow-hidden">
        <div
          className={`h-full bg-signal rounded-l-full transition-[width] duration-500 ${a >= b ? '' : 'opacity-40'}`}
          style={{ width: `${widthA}%` }}
        />
      </div>
      <div className="flex-1 flex justify-start bg-raised rounded-r-full overflow-hidden">
        <div
          className={`h-full bg-rival rounded-r-full transition-[width] duration-500 ${b >= a ? '' : 'opacity-40'}`}
          style={{ width: `${widthB}%` }}
        />
      </div>
    </div>
  );
}

interface TugRowData {
  id: string;
  label: string;
  /** Bar amounts for each side: whoever has more gets the longer bar. */
  a: number;
  b: number;
  /** The figures shown at each end of the bar. */
  textA: string;
  textB: string;
  /** Shown under the name for stats where the smaller number is the better one. */
  note?: string;
}

/** One stat: its name above, each player's figure at their end of the joined bar. */
function TugRow({ label, a, b, textA, textB, note }: TugRowData) {
  const figure = (lead: boolean, side: 'A' | 'B') =>
    `w-12 sm:w-14 shrink-0 tabular-nums text-body ${side === 'B' ? 'text-right' : ''} ${
      lead ? 'font-semibold text-ink' : 'text-ink-3'
    }`;
  return (
    <li className="py-2" aria-label={`${label}: ${textA} against ${textB}`}>
      <div className="text-center text-xs font-medium text-ink-2 leading-snug">
        {label}
        {note && <span className="font-normal text-ink-4"> · {note}</span>}
      </div>
      <div className="mt-1.5 flex items-center gap-2 sm:gap-3">
        <span className={figure(a > b, 'A')}>{textA}</span>
        <div className="flex-1 min-w-0">
          <TugBar a={a} b={b} />
        </div>
        <span className={figure(b > a, 'B')}>{textB}</span>
      </div>
    </li>
  );
}

/** Bar amounts for two values: the bigger value gets the longer bar. */
function tugAmounts(valA: number | null, valB: number | null): { a: number; b: number } | null {
  if (valA === null && valB === null) return null;
  let a = valA ?? 0;
  let b = valB ?? 0;
  // Values below zero (goals prevented, finishing) are shifted so both bars start at the centre.
  const floor = Math.min(0, a, b);
  a -= floor;
  b -= floor;
  return { a, b };
}

/** Goals plus assists per 90, once there are enough minutes for it to mean something. */
function gaPer90(player: Player): number | null {
  return player.minutes >= 270 ? per90(player.line.goals + player.line.assists, player.minutes) : null;
}

function basicTug(
  id: string,
  label: string,
  a: number | null,
  b: number | null,
  format: 'integer' | 'decimal2' = 'integer'
): TugRowData | null {
  const amounts = tugAmounts(a, b);
  return amounts ? { id, label, ...amounts, textA: formatValue(a, format), textB: formatValue(b, format) } : null;
}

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
  const isGKMatchup = playerA.roleGroup === 'GK' && playerB.roleGroup === 'GK';
  // Figures as season totals or per 90; the bars follow the figures.
  const [mode, setMode] = useState<StatMode>('total');

  // The contest itself: rounds, score and verdict, always on per-90 / rate values.
  const { result, pool } = useMemo(() => scoreMatchup(playerA, playerB), [playerA, playerB]);
  const { score, verdict } = result;
  const cardA = useMemo(() => cardFor(playerA), [playerA]);
  const cardB = useMemo(() => cardFor(playerB), [playerB]);

  // A round neither player has a number for (FotMob publishes fewer Champions League stats,
  // or a sample is too small) is left out.
  const rows: VsComparisonRow[] = useMemo(
    () => buildVsRows(playerA, playerB, result, MODE).filter((row) => row.outcome !== 'void'),
    [playerA, playerB, result]
  );

  // Every stat both players are measured on, in the profile's sections and order.
  const groupedSections = useMemo(() => {
    const sections = profileSections(isGKMatchup ? 'GK' : playerA.roleGroup);
    return sections
      .map((sec) => ({
        id: sec.id,
        title: sec.title,
        rows: sec.metricIds
          .map((id) => DISPLAY_METRICS[id])
          .filter((def): def is MetricDef => Boolean(def))
          .map((def): TugRowData | null => {
            const valA = metricValue(playerA, def, mode);
            const valB = metricValue(playerB, def, mode);
            const amounts = tugAmounts(valA, valB);
            if (!amounts) return null;
            return {
              id: def.id,
              label: metricLabel(def, mode).replace(/ \(PAdj\)$/, ''),
              ...amounts,
              textA: formatMetric(valA, def, mode),
              textB: formatMetric(valB, def, mode),
              note: def.lowerIsBetter ? 'fewer is better' : undefined,
            };
          })
          .filter((r): r is TugRowData => r !== null),
      }))
      .filter((sec) => sec.rows.length > 0);
  }, [playerA, playerB, mode, isGKMatchup]);

  // The unscored all-competitions comparison.
  const basicSections = useMemo(() => {
    const a = playerA;
    const b = playerB;
    const season = [
      basicTug('games', 'Games', a.line.apps, b.line.apps),
      basicTug('goals', 'Goals', a.line.goals, b.line.goals),
      basicTug('assists', 'Assists', a.line.assists, b.line.assists),
      basicTug('minutes', 'Minutes', a.minutes, b.minutes),
      basicTug('ga90', 'Goals + assists per 90', gaPer90(a), gaPer90(b), 'decimal2'),
      basicTug('rating', 'Average rating', a.line.rating, b.line.rating, 'decimal2'),
      basicTug('potm', 'Player of the match', a.allx?.potm ?? null, b.allx?.potm ?? null),
    ].filter((r): r is TugRowData => r !== null);
    const recent = a.form30 && b.form30 ? { a: a.form30, b: b.form30, title: 'Last 30 days' } : null;
    const form = recent
      ? [
          basicTug('f-goals', 'Goals', recent.a.goals, recent.b.goals),
          basicTug('f-assists', 'Assists', recent.a.assists, recent.b.assists),
          basicTug('f-games', 'Games', recent.a.matches, recent.b.matches),
          basicTug('f-rating', 'Average rating', recent.a.avgRating, recent.b.avgRating, 'decimal2'),
        ].filter((r): r is TugRowData => r !== null)
      : [];
    return [
      { id: 'season', title: 'Season, all competitions', rows: season },
      { id: 'form', title: recent?.title ?? '', rows: form },
    ].filter((sec) => sec.rows.length > 0);
  }, [playerA, playerB]);

  // Radar axes for the share card only; the page itself no longer draws the radar.
  const exportRadarAxes: VsRadarAxis[] = useMemo(() => {
    const ids =
      playerA.roleGroup === playerB.roleGroup
        ? RADAR_BY_GROUP[playerA.roleGroup]
        : result.rounds.map((r) => r.metric.id);
    return ids
      .map((id) => ({
        label: radarLabel(METRICS_BY_ID[id]),
        pctA: percentileIn(pool, id, playerA.ctx),
        pctB: percentileIn(pool, id, playerB.ctx),
      }))
      .filter((axis) => axis.pctA !== null || axis.pctB !== null);
  }, [playerA, playerB, result, pool]);

  const openShare = () =>
    onExportCard({
      kind: 'vs',
      playerA,
      playerB,
      rows,
      score,
      verdict,
      radarAxes: exportRadarAxes,
      mode: MODE,
      cardA,
      cardB,
    });

  const compatiblePool = useMemo(
    () => allPlayers.filter((p) => (isGKMatchup ? p.roleGroup === 'GK' : p.roleGroup !== 'GK')),
    [allPlayers, isGKMatchup]
  );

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

  const side = (player: Player, card: typeof cardA, which: 'A' | 'B') => (
    <div className="min-w-0">
      <div className={`mb-2.5 flex ${which === 'B' ? 'justify-end' : ''}`}>
        <PlayerCombobox
          ariaLabel={which === 'A' ? 'Select first player' : 'Select second player'}
          selected={player}
          players={compatiblePool}
          allPlayers={allPlayers}
          isGKMatchup={isGKMatchup}
          onSelect={which === 'A' ? onSelectPlayerA : onSelectPlayerB}
          align={which === 'A' ? 'left' : 'right'}
        />
      </div>
      {/* Tiles on a phone, where two full cards do not fit side by side */}
      <div className="sm:hidden">
        <PlayerCard card={card} density="tile" animate from={which === 'A' ? 'left' : 'right'} />
      </div>
      <div className="hidden sm:block">
        <PlayerCard card={card} flippable animate from={which === 'A' ? 'left' : 'right'} />
      </div>
      <button
        type="button"
        onClick={() => onOpenProfile(player)}
        className={`mt-2 flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-xs font-medium text-ink-2 hover:text-ink rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
          which === 'B' ? 'ml-auto' : ''
        }`}
      >
        <span aria-hidden="true" className={`size-2 shrink-0 ${which === 'A' ? 'bg-signal' : 'bg-rival'}`} />
        Open {player.lastName}&apos;s profile
      </button>
    </div>
  );

  const legend = (
    <div className="flex items-center justify-between gap-3 text-xs font-semibold text-ink">
      <span className="inline-flex items-center gap-1.5 min-w-0">
        <span aria-hidden="true" className="size-2.5 shrink-0 rounded-sm bg-signal" />
        <span className="truncate">{playerA.lastName}</span>
      </span>
      <span className="inline-flex items-center gap-1.5 min-w-0">
        <span className="truncate">{playerB.lastName}</span>
        <span aria-hidden="true" className="size-2.5 shrink-0 rounded-sm bg-rival" />
      </span>
    </div>
  );

  const sections = scored ? groupedSections : basicSections;

  return (
    <section aria-label="VS Head-to-Head Comparison" className="space-y-6 min-w-0">
      {/* The face-off: two season cards, who comes out on top between them */}
      <div className="bg-surface border border-line rounded-2xl p-4 sm:p-6 lg:p-8 min-w-0">
        <div className="grid grid-cols-2 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)_minmax(0,300px)] gap-x-4 sm:gap-x-6 lg:gap-x-8 gap-y-6 items-start lg:items-center">
          {side(playerA, cardA, 'A')}

          {/* Verdict: under the cards on small screens, between them on wide ones */}
          <div className="order-last lg:order-none col-span-2 lg:col-span-1 min-w-0 text-center">
            <div className="flex justify-center">
              <Segmented ariaLabel="Competition" value={scope} onChange={onSelectScope} options={scopeOptions} />
            </div>

            {scored ? (
              <>
                <p className="mt-6 font-editorial text-figure sm:text-name leading-[0.95] text-ink">
                  {verdict.headline}
                </p>
                {/* Stats won, as one bar: no figures, just who has more of them */}
                <div className="mt-5 max-w-[360px] mx-auto">
                  {legend}
                  <div
                    className="mt-2"
                    role="img"
                    aria-label={`Stats won: ${playerA.lastName} ${score.a}, ${playerB.lastName} ${score.b}`}
                  >
                    <TugBar a={score.a} b={score.b} size="hero" />
                  </div>
                  <p className="mt-2 text-meta text-ink-4">Stats won</p>
                </div>
              </>
            ) : (
              <>
                <p className="mt-6 font-editorial text-figure sm:text-name leading-[0.95] text-ink">All competitions</p>
                <p className="mt-2 text-body text-ink-3">Every club match, side by side.</p>
              </>
            )}

            <div className="mt-5 flex items-center justify-center gap-2">
              {scored && (
                <button
                  type="button"
                  onClick={openShare}
                  aria-label="Share this result"
                  title="Share this result"
                  className="inline-flex items-center justify-center gap-2 h-11 px-4 shrink-0 text-body font-medium text-signal-ink bg-ink hover:bg-white rounded-lg transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                >
                  <Share className="w-[18px] h-[18px]" strokeWidth={2} />
                  <span aria-hidden="true">Share</span>
                </button>
              )}
              <CopyLinkButton />
            </div>
          </div>

          {side(playerB, cardB, 'B')}
        </div>

        {isGKMatchup && (
          <p className="mt-5 text-xs text-ink-4 text-center">Goalkeepers can only be compared with goalkeepers</p>
        )}
      </div>

      {/* Stat by stat: one bar each, meeting in the middle */}
      <div className="bg-surface border border-line rounded-2xl py-5 sm:py-6 px-4 sm:px-6 min-w-0 max-w-[880px] mx-auto">
        <div className="pb-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex items-start gap-1">
            <div className="min-w-0">
              <h2 className="text-title font-medium text-ink">Stat by stat</h2>
              <p className="text-xs text-ink-3 mt-1">
                {!scored
                  ? 'Every club match. The longer bar has more'
                  : mode === 'total'
                    ? 'Season totals. The longer bar has more'
                    : 'Per 90 minutes. The longer bar has more'}
              </p>
            </div>
          <InfoPopover title="How to read the bars">
            {scored ? (
              <>
                <p>
                  Each stat is one bar split down the middle, with each player&apos;s figure at their end. The
                  player with more fills their half; the other&apos;s bar is as long as their share of that.
                </p>
                <p>
                  Totals are season counts. Per 90 divides by minutes played and multiplies by 90, so a player
                  with fewer minutes is not punished for it. Rates such as pass accuracy are the same in both.
                </p>
                <p>For stats marked fewer is better, the smaller number is the better one.</p>
              </>
            ) : (
              <p>
                Club matches in every competition; friendlies and internationals are left out. FotMob&apos;s match
                logs carry goals, assists and ratings, so that is what is compared here.
              </p>
            )}
          </InfoPopover>
          </div>
          {scored && (
            <Segmented
              ariaLabel="Figures as totals or per 90"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'total', label: 'Totals' },
                { value: 'per90', label: 'Per 90' },
              ]}
            />
          )}
        </div>

        <div className="pt-4 sticky top-[calc(4rem+env(safe-area-inset-top))] z-10 bg-surface pb-2">{legend}</div>

        <div className="divide-y divide-line">
          {sections.map((sec) => (
            <div key={sec.id} className="py-3 first:pt-1 last:pb-0">
              <h3 className="pb-1 label-quiet text-ink-4 text-center">{sec.title}</h3>
              <ul>
                {sec.rows.map((row) => (
                  <TugRow key={row.id} {...row} />
                ))}
              </ul>
            </div>
          ))}
        </div>

        {(verdict.crossPosition ||
          (scope === 'league' && playerA.leagueId !== playerB.leagueId && (verdict.crossLeague || playerA.leagueTier === 'other'))) && (
          <div className="mt-3 pt-3 border-t border-line text-xs text-ink-4 space-y-1">
            {scored && verdict.crossPosition && (
              <p>
                Different positions ({GROUP_NAME[playerA.roleGroup].toLowerCase()} and{' '}
                {GROUP_NAME[playerB.roleGroup].toLowerCase()}): only the stats both are measured on are shown.
              </p>
            )}
            {scope === 'league' && playerA.leagueId !== playerB.leagueId && (
              <p>Different leagues: the numbers are not adjusted for league strength.</p>
            )}
          </div>
        )}
      </div>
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
  const cardA = useMemo(() => cardFor(playerA), [playerA]);

  return (
    <section aria-label="VS Head-to-Head Comparison" className="space-y-6 min-w-0">
      {/* A's card is on the table; B's place is an empty card */}
      <div className="bg-surface border border-line rounded-2xl p-4 sm:p-6 lg:p-8 min-w-0">
        <div className="grid grid-cols-2 gap-x-4 sm:gap-x-10 max-w-[680px] mx-auto items-start">
          <div className="min-w-0">
            <div className="mb-2.5 flex">
              <PlayerCombobox
                ariaLabel="Select first player"
                selected={playerA}
                players={compatiblePool}
                allPlayers={allPlayers}
                isGKMatchup={isGK}
                onSelect={onSelectPlayerA}
                align="left"
              />
            </div>
            <div className="sm:hidden">
              <PlayerCard card={cardA} density="tile" />
            </div>
            <div className="hidden sm:block">
              <PlayerCard card={cardA} flippable />
            </div>
            <button
              type="button"
              onClick={() => onOpenProfile(playerA)}
              className="mt-2.5 min-h-[44px] sm:min-h-0 text-xs font-medium text-ink-2 hover:text-ink rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
            >
              Open {playerA.lastName}&apos;s profile
            </button>
          </div>

          <div className="min-w-0">
            <div className="mb-2.5 h-11 sm:h-8" aria-hidden="true" />
            <div className="aspect-[5/7] rounded-[1.125rem] border border-dashed border-line-strong bg-sunken flex flex-col items-center justify-center gap-3 p-3 sm:p-6 text-center">
              <p className="font-editorial text-figure sm:text-name text-ink-4 leading-none">Opponent</p>
              <p className="text-meta sm:text-xs text-ink-3 leading-relaxed max-w-[26ch]">
                Choose {isGK ? 'a goalkeeper' : `a ${GROUP_NAME[playerA.roleGroup].toLowerCase()} or any outfield player`}{' '}
                to compare.
              </p>
              <div className="w-full max-w-[220px]">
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
              </div>
            </div>
          </div>
        </div>

        <p className="mt-6 text-xs text-ink-3 text-center max-w-sm mx-auto leading-relaxed">
          {isGK
            ? 'Goalkeepers can only be compared with goalkeepers.'
            : 'Pick a second player to see the rounds, the radar overlay and the shareable card.'}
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
            ? 'pl-3 pr-2.5 rounded-lg bg-raised border border-line hover:border-line-hover text-ink-2 hover:text-ink'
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
