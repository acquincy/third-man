import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, Share, UserPlus } from 'lucide-react';
import { buildVsRows, type ExportCardPayload, type VsComparisonRow, type VsRadarAxis } from '../lib/cardRenderer';
import { formatShortClubName } from '../lib/clubs';
import { GROUP_NAME, VS_SECTIONS, radarLabel, vsSectionOf } from '../lib/metrics';
import { CARD_SKILL_NAME, METRICS_BY_ID, RADAR_BY_GROUP, percentileIn } from '../lib/stats';
import {
  cardFor,
  referencePoolLabel,
  scoreMatchup,
  sharedScopeKinds,
  viewForKind,
} from '../services/playerRepository';
import type { Player, ScopeKind, StatMode } from '../types/player';
import { InfoPopover } from './InfoPopover';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerCard } from './PlayerCard';
import { CopyLinkButton, useCountUp } from './Poster';
import { RadarPlot, type RadarAxisPoint } from './RadarPlot';
import { Segmented } from './Segmented';
import { CompIcon } from './CompIcon';
import { SelectMenu } from './SelectMenu';

interface VsViewProps {
  allPlayers: Player[];
  /** Default views; the competition is chosen with `scope`. */
  playerA: Player;
  playerB: Player | null;
  /** League, Champions League or all competitions (league and Champions League combined). */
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

type RowOutcome = VsComparisonRow['outcome'] | 'none';

/** W for the round's winner, D for a draw; the side keeps its own colour. */
function RoundMark({ side, outcome }: { side: 'A' | 'B'; outcome: RowOutcome }) {
  const base = 'inline-flex items-center justify-center size-5 shrink-0 rounded text-meta font-semibold leading-none';
  if (outcome === side) {
    return (
      <span className={`${base} ${side === 'A' ? 'bg-signal text-signal-ink' : 'bg-rival text-signal-ink'}`}>
        W<span className="sr-only"> (won)</span>
      </span>
    );
  }
  if (outcome === 'draw') {
    return (
      <span className={`${base} border border-line-strong text-ink-3`}>
        D<span className="sr-only"> (drawn)</span>
      </span>
    );
  }
  return <span aria-hidden="true" className={base} />;
}

/** One side of a round: a bar as long as the player's percentile, growing out from the middle. */
function SideBar({ side, pct, lead, median }: { side: 'A' | 'B'; pct: number | null; lead: boolean; median: boolean }) {
  const colour = side === 'A' ? 'bg-signal' : 'bg-rival';
  return (
    <div className={`relative h-2 bg-raised overflow-hidden ${side === 'A' ? 'rounded-l-full' : 'rounded-r-full'}`}>
      {pct !== null && (
        <div
          className={`absolute inset-y-0 ${side === 'A' ? 'right-0 rounded-l-full' : 'left-0 rounded-r-full'} ${colour} ${lead ? '' : 'opacity-35'}`}
          style={{ width: `${Math.max(3, pct)}%` }}
        />
      )}
      {/* The median of the pool, on both sides */}
      {median && <span aria-hidden="true" className="halfway-line absolute inset-y-0 left-1/2" />}
    </div>
  );
}

interface RoundRowProps {
  /** Skill name above the stat ("Finishing"); left out on the unscored comparison. */
  skill?: string;
  label: string;
  note?: string;
  formattedA: string;
  formattedB: string;
  /** Bar lengths, 0–100. */
  barA: number | null;
  barB: number | null;
  outcome: RowOutcome;
  /** True when the bars are percentiles, so the median mark applies. */
  percentiles?: boolean;
}

/** One round of the scorecard: mark, value and bar on each side, the skill in the middle. */
function RoundRow({ skill, label, note, formattedA, formattedB, barA, barB, outcome, percentiles = false }: RoundRowProps) {
  const valueClass = (side: 'A' | 'B') => (outcome === side ? 'text-ink font-semibold' : 'text-ink-3');
  return (
    <li className="px-1 md:px-2 py-2.5 flex flex-col gap-1.5 md:grid md:grid-cols-[20px_64px_1fr_176px_1fr_64px_20px] md:items-center md:gap-3">
      <div className="text-center px-1 min-w-0 md:order-4">
        {skill && <div className="text-meta leading-tight text-ink-4">{skill}</div>}
        <div className="text-xs font-medium leading-snug text-ink">{label}</div>
        {note && <div className="text-meta leading-snug text-ink-4">{note}</div>}
      </div>

      <div className="flex items-center gap-1.5 w-full md:contents">
        <span className="inline-flex md:order-1">
          <RoundMark side="A" outcome={outcome} />
        </span>
        <div className={`w-11 md:w-auto shrink-0 text-meta md:text-body tabular-nums md:order-2 ${valueClass('A')}`}>
          {formattedA}
        </div>
        <div className="flex-1 min-w-0 md:order-3">
          <SideBar side="A" pct={barA} lead={outcome === 'A'} median={percentiles} />
        </div>
        <div className="flex-1 min-w-0 md:order-5">
          <SideBar side="B" pct={barB} lead={outcome === 'B'} median={percentiles} />
        </div>
        <div className={`w-11 md:w-auto shrink-0 text-right text-meta md:text-body tabular-nums md:order-6 ${valueClass('B')}`}>
          {formattedB}
        </div>
        <span className="inline-flex md:order-7">
          <RoundMark side="B" outcome={outcome} />
        </span>
      </div>
    </li>
  );
}

/** Minutes and games under a card, with the low-sample flag when the player is under the bar. */
function SampleLine({ player, align }: { player: Player; align: 'left' | 'right' }) {
  return (
    <div
      className={`mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta sm:text-xs text-ink-3 tabular-nums ${
        align === 'right' ? 'justify-end text-right' : ''
      }`}
    >
      <span>
        {player.minutes.toLocaleString('en-US')} min · {player.matchesPlayed} {player.matchesPlayed === 1 ? 'game' : 'games'}
      </span>
      {!player.qualified && (
        <span
          title={`Rankings settle at ${player.minMinutes.toLocaleString('en-US')} minutes`}
          className="inline-flex items-center h-5 px-2 rounded-full border border-line-strong text-meta font-medium text-ink-2"
        >
          Low sample
        </span>
      )}
    </div>
  );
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
  // Per 90 is the fair default; Totals only changes the figures shown, never who wins a round.
  const [mode, setMode] = useState<StatMode>('per90');
  const isGKMatchup = playerA.roleGroup === 'GK' && playerB.roleGroup === 'GK';

  // The contest itself: rounds, score and verdict, always on per-90 / rate values.
  const { result, pool } = useMemo(() => scoreMatchup(playerA, playerB), [playerA, playerB]);
  const { score, verdict } = result;
  const decided = score.a + score.b + score.draws;
  const poolLabel = useMemo(() => referencePoolLabel(playerA, playerB, pool), [playerA, playerB, pool]);
  const cardA = useMemo(() => cardFor(playerA), [playerA]);
  const cardB = useMemo(() => cardFor(playerB), [playerB]);

  // FotMob publishes fewer Champions League stats; a round neither player has a number for is
  // left out there (and in all competitions) instead of being listed as void.
  const unpublished = useMemo(
    () =>
      new Set(
        scope !== 'league'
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
      .filter((pt) => scope === 'league' || pt.pctA !== null || pt.pctB !== null);
  }, [playerA, playerB, result, pool, unpublished, scope]);

  const exportRadarAxes: VsRadarAxis[] = useMemo(
    () => radarPoints.map((pt) => ({ label: pt.label, pctA: pt.pctA, pctB: pt.pctB ?? null })),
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
      cardA,
      cardB,
    });

  const compatiblePool = useMemo(
    () => allPlayers.filter((p) => (isGKMatchup ? p.roleGroup === 'GK' : p.roleGroup !== 'GK')),
    [allPlayers, isGKMatchup]
  );

  const sameLeague = playerA.leagueId === playerB.leagueId;
  const leagueName = sameLeague && sharedScopes.includes('league') ? playerA.league : 'League';
  const scopeOptions = [
    {
      value: 'all' as const,
      label: 'All competitions',
      icon: <CompIcon comp="all" />,
      description: 'League and Champions League combined',
      disabled: !sharedScopes.includes('all'),
    },
    {
      value: 'league' as const,
      icon: <CompIcon comp="league" />,
      // Named when both play in the same covered league; otherwise each player's own league.
      label: leagueName,
      description: sharedScopes.includes('league')
        ? sameLeague
          ? undefined
          : 'Each player in their own league'
        : 'Both players need league minutes in a covered league',
      disabled: !sharedScopes.includes('league'),
    },
    {
      value: 'ucl' as const,
      label: 'Champions League',
      icon: <CompIcon comp="ucl" />,
      description: sharedScopes.includes('ucl') ? undefined : 'Both players need Champions League minutes this season',
      disabled: !sharedScopes.includes('ucl'),
    },
  ];
  const scopeTag = scope === 'ucl' ? 'Champions League · ' : scope === 'all' ? 'League + Champions League · ' : '';

  const tally = [score.draws > 0 && `${score.draws} drawn`, voidShown > 0 && `${voidShown} void`].filter(Boolean);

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
      <SampleLine player={player} align={which === 'A' ? 'left' : 'right'} />
      <button
        type="button"
        onClick={() => onOpenProfile(player)}
        className={`mt-1.5 flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-xs font-medium text-ink-2 hover:text-ink rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
          which === 'B' ? 'ml-auto' : ''
        }`}
      >
        <span aria-hidden="true" className={`size-2 shrink-0 ${which === 'A' ? 'bg-signal' : 'bg-rival'}`} />
        Open {player.lastName}&apos;s profile
      </button>
    </div>
  );

  return (
    <section aria-label="VS Head-to-Head Comparison" className="space-y-6 min-w-0">
      {/* The face-off: two season cards, the scoreline between them */}
      <div className="bg-surface border border-line rounded-2xl p-4 sm:p-6 lg:p-8 min-w-0">
        <div className="grid grid-cols-2 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)_minmax(0,300px)] gap-x-4 sm:gap-x-6 lg:gap-x-8 gap-y-6 items-start lg:items-center">
          {side(playerA, cardA, 'A')}

          {/* Score and verdict: under the cards on small screens, between them on wide ones */}
          <div className="order-last lg:order-none col-span-2 lg:col-span-1 min-w-0 text-center">
            <div className="flex justify-center">
              <SelectMenu
                ariaLabel="Competition"
                value={scope}
                onChange={onSelectScope}
                options={scopeOptions}
                align="center"
                className="w-auto"
              />
            </div>

            <div
              role="img"
              aria-label={`Rounds won out of ${decided}: ${playerA.lastName} ${score.a}, ${playerB.lastName} ${score.b}${
                score.draws > 0 ? `, ${score.draws} drawn` : ''
              }`}
              className="mt-5 font-score text-ink leading-none tabular-nums select-none text-[clamp(4.5rem,13vw,8.5rem)]"
            >
              {shownA}
              <span className="text-ink-4 mx-[0.08em]">–</span>
              {shownB}
            </div>
            {tally.length > 0 && <p className="mt-1 text-body text-ink-3 tabular-nums">({tally.join(', ')})</p>}
            <p className="mt-4 font-editorial text-figure sm:text-name leading-[0.95] text-signal">
              {verdict.headline}
            </p>
            <p className="mt-2 text-lead text-ink-2 leading-snug max-w-[44ch] mx-auto">{verdict.line}</p>
            <p className="mt-1.5 text-xs text-ink-4">
              {scopeTag}
              {verdict.detail}
            </p>
            <div className="mt-5 flex items-center justify-center gap-2">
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
              <CopyLinkButton />
            </div>
          </div>

          {side(playerB, cardB, 'B')}
        </div>

        {isGKMatchup && (
          <p className="mt-5 text-xs text-ink-4 text-center">Goalkeepers can only be compared with goalkeepers</p>
        )}
      </div>

      {/* The six numbers on each card, side by side. Display only: the rounds decide the result. */}
      {cardA.faceKind === 'ranked' && cardB.faceKind === 'ranked' && cardA.face.length === cardB.face.length && (
        <div className="bg-surface border border-line rounded-2xl px-4 py-4 sm:px-6 sm:py-5 min-w-0">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-body font-medium text-ink">
              Card stats <span className="text-ink-3 font-normal">· not scored</span>
            </h2>
            <InfoPopover title="Card stats" align="right">
              <p>
                The six stats printed on each card, ranked among {cardA.facePeerLabel}. They compare across
                positions, the way a game card does.
              </p>
              <p>They are for display only. The rounds below decide the head-to-head.</p>
            </InfoPopover>
          </div>
          <ul className="mt-3 grid grid-cols-3 sm:grid-cols-6 gap-x-2 gap-y-3">
            {cardA.face.map((fa, i) => {
              const fb = cardB.face[i];
              const lead = fa.pct !== null && fb.pct !== null && fa.pct !== fb.pct ? (fa.pct > fb.pct ? 'A' : 'B') : null;
              return (
                <li
                  key={fa.id}
                  aria-label={`${fa.name}: ${playerA.lastName} ${fa.value}, ${playerB.lastName} ${fb.value}`}
                  className="text-center min-w-0"
                >
                  <div className="label-quiet text-ink-3">{fa.label}</div>
                  <div className="mt-1 flex items-baseline justify-center gap-1.5 tabular-nums text-lead">
                    <span className={lead === 'A' ? 'font-semibold text-ink' : 'text-ink-3'}>{fa.value}</span>
                    <span aria-hidden="true" className="text-ink-4 text-xs">–</span>
                    <span className={lead === 'B' ? 'font-semibold text-ink' : 'text-ink-3'}>{fb.value}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Rounds scorecard + radar overlay */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0">
        <div
          className={`${radarPoints.length >= 3 ? 'lg:col-span-7' : 'lg:col-span-12'} bg-surface border border-line rounded-2xl py-5 sm:py-6 px-2 sm:px-4 min-w-0`}
        >
          <div className="px-2 pb-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 sm:gap-2">
              <h2 className="text-title font-medium text-ink">Rounds</h2>
              <InfoPopover title="How the rounds are scored" align="left">
                <p>
                  Each row is one round, and each round is one skill. Rounds are decided on per-90 values and
                  success rates, so the winner never changes when you switch to Totals.
                </p>
                <p>
                  A bar is the player&apos;s percentile among {poolLabel}; the dashed mark is the median. W marks the
                  winner of a round and D a draw, when the gap is too small to matter. A round is void when a player
                  does not have enough data.
                </p>
                <p>
                  Penalties, fouls, cards and team results never score. For stats marked fewer-is-better, the lower
                  number wins.
                </p>
                {scope === 'all' && (
                  <p>
                    All competitions adds each player&apos;s league and Champions League numbers together and ranks
                    them against everybody else&apos;s combined numbers. Domestic cups are left out: FotMob publishes
                    no detailed stats for them.
                  </p>
                )}
              </InfoPopover>
            </div>

            <Segmented
              ariaLabel="Comparison stat display mode"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'total', label: 'Totals' },
                { value: 'per90', label: 'Per 90' },
              ]}
            />
          </div>

          {/* Whose side is whose */}
          <div className="px-2 pt-3 flex items-center justify-between gap-3 text-xs font-medium text-ink">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span aria-hidden="true" className="size-2 shrink-0 bg-signal" />
              <span className="truncate">{playerA.lastName}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span className="truncate">{playerB.lastName}</span>
              <span aria-hidden="true" className="size-2 shrink-0 bg-rival" />
            </span>
          </div>

          {/* One row per round, grouped by the part of the game */}
          <div className="divide-y divide-line">
            {groupedSections.map((sec) => (
              <div key={sec.id} className="py-4 first:pt-3 last:pb-1">
                <h3 className="px-2 pb-2 label-quiet text-ink-4">{sec.title}</h3>
                <ul>
                  {sec.rows.map((row) => (
                    <RoundRow
                      key={row.metric.id}
                      skill={CARD_SKILL_NAME[row.metric.skill]}
                      label={row.plainLabel}
                      note={
                        row.outcome === 'draw'
                          ? 'Too close to call'
                          : row.outcome === 'void'
                            ? 'Void: not enough data'
                            : row.metric.lowerIsBetter
                              ? 'Fewer is better'
                              : undefined
                      }
                      formattedA={row.formattedA}
                      formattedB={row.formattedB}
                      barA={percentileIn(pool, row.metric.id, playerA.ctx)}
                      barB={percentileIn(pool, row.metric.id, playerB.ctx)}
                      outcome={row.outcome}
                      percentiles
                    />
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {/* What the rounds were ranked against, and any caveats */}
          <div className="mx-2 mt-3 pt-3 border-t border-line text-xs text-ink-3 space-y-1">
            <p>
              Bars are percentiles among {pool.size.toLocaleString('en-US')} {poolLabel}
              {scope === 'all' ? ' (league and Champions League combined)' : ''}, on per-90 rates.
            </p>
            {scope === 'all' && (
              <p>
                Domestic cups have no detailed stats, so they are left out. Where the Champions League does not
                publish a stat, the player&apos;s league rate stands in for those minutes.
              </p>
            )}
            {scope === 'ucl' && unpublished.size > 0 && (
              <p>
                Champions League · {decided} {decided === 1 ? 'round' : 'rounds'}. FotMob publishes fewer
                Champions League stats, so {unpublished.size} {unpublished.size === 1 ? 'round is' : 'rounds are'}{' '}
                left out.
              </p>
            )}
            {verdict.crossPosition && (
              <p>
                Different positions: {playerA.lastName} ({GROUP_NAME[playerA.roleGroup].toLowerCase()}) vs{' '}
                {playerB.lastName} ({GROUP_NAME[playerB.roleGroup].toLowerCase()}), judged on the skills both are
                measured on.
              </p>
            )}
            {scope === 'league' &&
              playerA.leagueId !== playerB.leagueId &&
              (verdict.crossLeague || playerA.leagueTier === 'other') && (
                <p>Different leagues: the numbers are not adjusted for league strength.</p>
              )}
          </div>
        </div>

        {/* Both profiles on one radar */}
        {radarPoints.length >= 3 && (
          <div className="lg:col-span-5 lg:sticky lg:top-20 bg-surface border border-line rounded-2xl p-4 sm:p-6 flex flex-col justify-between min-w-0">
            <div className="pb-3 border-b border-line mb-3 flex items-center justify-between gap-3">
              <h2 className="text-title font-medium text-ink">Profiles overlaid</h2>
              <InfoPopover title="Profiles overlaid">
                <p>Both players&apos; profiles on one chart, so you can see where each is stronger.</p>
                <p>
                  Each axis is a percentile: how a player&apos;s per-90 rate ranks among {poolLabel}. Both are
                  ranked in the same pool, so this chart does not change with the Totals / Per 90 toggle.
                </p>
                <p>Where the two outlines separate shows where one clearly leads.</p>
              </InfoPopover>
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
        className={`h-11 sm:h-9 inline-flex items-center gap-2 pr-3 rounded-full text-body font-semibold text-ink transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
          selected ? 'pl-1.5' : 'w-full pl-3'
        } ${open ? 'bg-hover' : 'bg-raised hover:bg-hover'}`}
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        {selected ? (
          <PlayerAvatar player={selected} size={24} />
        ) : (
          <UserPlus aria-hidden="true" className="w-5 h-5 shrink-0" strokeWidth={1.75} />
        )}
        <span className="flex-1 truncate min-w-0 text-left">{selected ? 'Change player' : placeholder}</span>
        <ChevronDown
          aria-hidden="true"
          className={`w-4 h-4 shrink-0 text-ink-2 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          strokeWidth={2}
        />
      </button>

      {open && (
        <div
          className={`absolute z-40 mt-1.5 w-[min(300px,calc(100vw-4rem))] sm:w-full sm:min-w-[300px] bg-raised border border-line rounded-xl shadow-[0_16px_40px_rgba(0,0,0,0.6)] overflow-hidden text-left pt-2 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="mx-2 mb-2 flex items-center gap-2.5 h-10 px-3.5 rounded-full bg-sunken border border-line focus-within:border-line-hover">
            <Search aria-hidden="true" className="w-4 h-4 text-ink-3 shrink-0" strokeWidth={1.75} />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isGKMatchup ? 'Filter goalkeepers' : 'Filter outfield players'}
              className="w-full bg-transparent text-base sm:text-body text-ink placeholder-ink-4 focus:outline-none"
            />
          </div>
          <div className="max-h-72 overflow-y-auto overscroll-contain pb-2">
            {filtered.length === 0 ? (
              <div className="px-4 py-6 text-center text-body text-ink-3">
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
                    className="w-full min-h-12 sm:min-h-11 px-4 py-2 flex items-center gap-4 text-left hover:bg-hover focus:outline-none focus-visible:bg-hover transition-colors duration-100"
                  >
                    <PlayerAvatar player={p} size={28} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-body text-ink truncate">{p.name}</span>
                      <span className="block text-meta text-ink-4 truncate">
                        {formatShortClubName(p.squad)} · {p.roleGroup}
                      </span>
                    </span>
                    <span aria-hidden="true" className="grid place-items-center size-5 shrink-0">
                      {p.id === selected?.id && <Check className="w-5 h-5 text-ink" strokeWidth={2} />}
                    </span>
                  </button>
                ))}
                {(isGKMatchup || hiddenGKMatch) && (
                  <div className="mt-1 px-4 py-2 text-meta text-ink-4 border-t border-line">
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
