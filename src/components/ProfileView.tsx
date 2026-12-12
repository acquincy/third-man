import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Share } from 'lucide-react';
import type { ExportCardPayload, ProfileHeadlineStat, ProfileRadarAxis } from '../lib/cardRenderer';
import { formatShortClubName } from '../lib/clubs';
import {
  DISPLAY_METRICS,
  GROUP_NAME,
  formatMetric,
  isFact,
  metricLabel,
  metricValue,
  profileSections,
} from '../lib/metrics';
import {
  HEADLINE_BY_GROUP,
  METRICS_BY_ID,
  RADAR_BY_GROUP,
  RARITY_LABEL,
  formatValue,
  percentileIn,
  tierFor,
  type CompKey,
  type MetricDef,
} from '../lib/stats';
import {
  canRankAgainstBig5,
  cardFor,
  combinedViewOf,
  compLabelOf,
  getCompareSuggestions,
  peerLabelFor,
  peerLeaguePhrase,
  poolFor,
  roleScoreOf,
  scopeKindOf,
  viewIn,
  type CardStat,
  type PoolChoice,
} from '../services/playerRepository';
import type { MetricEvaluation, PercentileProfile, Player, StatMode } from '../types/player';
import { getMinutesBreakdown } from '../lib/minutes';
import { buildClaim } from '../lib/poster';
import { ClubBadge } from './ClubBadge';
import { FormStrip } from './FormStrip';
import { InfoPopover } from './InfoPopover';
import { PercentileBar, ordinal } from './PercentileBar';
import { PlayerCard } from './PlayerCard';
import { CopyLinkButton } from './Poster';
import { RadarPlot, type RadarAxisPoint } from './RadarPlot';
import { CompIcon } from './CompIcon';
import { Segmented } from './Segmented';
import { SelectMenu } from './SelectMenu';
import { ShotMap } from './ShotMap';
import { VsEmblemIcon } from './VsEmblemIcon';

interface ProfileViewProps {
  /** The player's default view. */
  player: Player;
  /** The competition on screen. */
  comp: CompKey;
  onSelectComp: (comp: CompKey) => void;
  onOpenProfile: (player: Player) => void;
  onComparePlayer: (player: Player, opponent?: Player) => void;
  onExportCard: (payload: ExportCardPayload) => void;
}

/** One ranked stat as a row: name, per-90 value, bar from the halfway line, percentile. */
function StandingRow({ stat }: { stat: CardStat }) {
  return (
    <li className="py-2">
      <div className="flex items-baseline justify-between gap-3 text-body tabular-nums">
        <span className="min-w-0 truncate text-ink">{stat.label}</span>
        <span className="shrink-0 text-ink-3">
          {stat.value}
          <span className="ml-2 font-semibold text-ink">{stat.pct !== null ? ordinal(stat.pct) : '–'}</span>
        </span>
      </div>
      <PercentileBar pct={stat.pct} className="mt-2" />
    </li>
  );
}

export function ProfileView({
  player: basePlayer,
  comp,
  onSelectComp,
  onOpenProfile,
  onComparePlayer,
  onExportCard,
}: ProfileViewProps) {
  // Everything below reads the player in the chosen competition. All competitions reads league
  // and Champions League combined, which can be ranked (as on VS and the home boards); the raw
  // match-log totals are the fallback for a player with neither line.
  const player = useMemo(
    () => (comp === 'all' ? combinedViewOf(basePlayer) : null) ?? viewIn(basePlayer, comp) ?? basePlayer,
    [basePlayer, comp]
  );
  const combined = player.comp === 'combined';
  const scopeKind = scopeKindOf(player.comp);
  /** The match-log totals have goals, assists and ratings only, so nothing there is ranked. */
  const ranked = player.comp !== 'all';
  const minutesWord = scopeKind === 'ucl' ? 'Champions League' : combined ? 'league and Champions League' : 'league';

  // Counts read most naturally as season totals; rankings are always per 90 either way.
  const [mode, setMode] = useState<StatMode>('total');
  // Players outside the big five are ranked in their own league unless asked otherwise.
  const [against, setAgainst] = useState<PoolChoice>('own');
  const [statsOpen, setStatsOpen] = useState(false);
  const poolToggle = canRankAgainstBig5(player);
  const poolChoice: PoolChoice = poolToggle ? against : 'own';

  // The player's peers: their position, in the big five, their own league or the Champions League.
  const pool = useMemo(() => poolFor(player, poolChoice), [player, poolChoice]);
  const peerLabel = useMemo(() => peerLabelFor(player, pool, poolChoice), [player, pool, poolChoice]);
  const card = useMemo(() => cardFor(player, poolChoice), [player, poolChoice]);
  const comparePeers = useMemo(
    () => getCompareSuggestions(ranked ? player : basePlayer),
    [player, basePlayer, ranked]
  );

  useEffect(() => {
    setAgainst('own');
    setStatsOpen(false);
  }, [player.id]);

  const evaluateMetric = (def: MetricDef): MetricEvaluation => {
    const value = metricValue(player, def, mode);
    // Plain facts (shots, cards, saves) are shown but never ranked.
    const percentile = isFact(def) ? null : percentileIn(pool, def.id, player.ctx);
    return {
      metric: def,
      value,
      formattedValue: formatMetric(value, def, mode),
      percentile,
      peerMedian: pool.medians[def.id] ?? null,
      peerCount: pool.distributions[def.id]?.length ?? 0,
      tier: tierFor(percentile),
    };
  };

  // Fixed section and row order; a row is left out only when FotMob has no number for it.
  const categoryEvaluations = useMemo(() => {
    return profileSections(player.roleGroup)
      .map((cat) => ({
        ...cat,
        rows: cat.metricIds
          .map((id) => DISPLAY_METRICS[id])
          .filter((def): def is MetricDef => Boolean(def))
          .map((def) => evaluateMetric(def))
          .filter((ev) => ev.value !== null && Number.isFinite(ev.value)),
      }))
      .filter((cat) => cat.rows.length > 0);
  }, [player, mode, pool]);
  const statCount = categoryEvaluations.reduce((n, cat) => n + cat.rows.length, 0);

  // The three stats this position is judged on first, with their percentiles. All competitions
  // has no such stats, so it leads with what the match log does carry.
  const headline = useMemo(() => {
    if (!ranked) {
      const { line } = player;
      const rating = { label: 'Average rating', value: formatValue(line.rating, 'decimal2'), percentile: null };
      const plain = (label: string, n: number) => ({ label, value: n.toLocaleString('en-US'), percentile: null });
      return player.roleGroup === 'GK'
        ? [plain('Player of the match', player.allx?.potm ?? 0), plain('Yellow cards', line.yellow), rating]
        : [plain('Goals', line.goals), plain('Assists', line.assists), rating];
    }
    // The position's headline stats; where FotMob has no number for one (the Champions League
    // has no aerials, for instance) the next radar stat with a number steps in.
    const preferred = HEADLINE_BY_GROUP[player.roleGroup];
    const candidates = [...new Set([...preferred, ...RADAR_BY_GROUP[player.roleGroup]])];
    const withValue = candidates.filter((id) => metricValue(player, METRICS_BY_ID[id], 'total') !== null);
    const ids = [...new Set([...withValue, ...preferred])].slice(0, preferred.length);
    return ids.map((id) => {
      const def = METRICS_BY_ID[id];
      const value = metricValue(player, def, 'total');
      return {
        label: metricLabel(def, 'total'),
        value: formatMetric(value, def, 'total'),
        percentile: percentileIn(pool, id, player.ctx),
      };
    });
  }, [player, pool, ranked]);
  const headlineStats: ProfileHeadlineStat[] = headline.map(({ label, value }) => ({ label, value }));

  // The player's best real ranking, as the headline of the page and of the share card.
  const minutes = useMemo(() => getMinutesBreakdown(player), [player]);
  const claim = useMemo(
    () => buildClaim(categoryEvaluations.flatMap((c) => c.rows), peerLabel, player.qualified),
    [categoryEvaluations, peerLabel, player.qualified]
  );

  const exportProfile: PercentileProfile = useMemo(
    () => ({
      player,
      roleGroup: player.roleGroup,
      mode,
      minMinutes: player.minMinutes,
      peerCount: pool.size,
      peerLabel,
      meetsThreshold: player.qualified,
      evaluations: categoryEvaluations.flatMap((c) => c.rows),
      averagePercentile: roleScoreOf(player),
    }),
    [categoryEvaluations, player, mode, pool, peerLabel]
  );

  const exportRadarAxes: ProfileRadarAxis[] = useMemo(() => {
    // FotMob publishes fewer Champions League stats; an axis with nothing to plot is dropped.
    const plotted = card.radar.filter((a) => a.pct !== null);
    const axes = scopeKind !== 'league' && plotted.length >= 3 ? plotted : card.radar;
    const topIds = new Set(
      [...plotted]
        .sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0))
        .slice(0, 3)
        .map((a) => a.id)
    );
    return axes.map((a) => ({
      label: a.label,
      shortLabel: a.short,
      pct: a.pct,
      value: a.value,
      isTop: topIds.has(a.id),
    }));
  }, [card, scopeKind]);

  const radarPoints: RadarAxisPoint[] = useMemo(
    () =>
      exportRadarAxes.map((a, i) => ({
        id: `${i}-${a.label}`,
        label: a.label,
        shortLabel: a.shortLabel,
        pctA: a.pct,
        valA: a.value,
      })),
    [exportRadarAxes]
  );

  // Share is the primary action; Compare leads to VS with the opponent slot open.
  const actions = (
    <>
      {ranked && (
        <button
          type="button"
          onClick={() => {
            onExportCard({
              kind: 'profile',
              profile: exportProfile,
              headlineStats,
              radarAxes: exportRadarAxes,
              claim,
              card,
            });
          }}
          aria-label="Share card"
          title="Share card"
          className="inline-flex items-center justify-center size-11 shrink-0 text-signal-ink bg-ink hover:bg-white rounded-lg transition-colors duration-150 disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
        >
          <Share className="w-[18px] h-[18px]" strokeWidth={2} />
        </button>
      )}

      <button
        type="button"
        onClick={() => onComparePlayer(player)}
        className="flex-1 inline-flex items-center justify-center gap-2 h-11 px-4 text-body font-medium text-ink bg-surface hover:bg-raised border border-line-strong hover:border-line-hover rounded-lg transition-colors duration-150 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
      >
        <VsEmblemIcon width={26} height={15} className="shrink-0" />
        <span>Compare</span>
      </button>

      <CopyLinkButton />
    </>
  );

  return (
    <section aria-label={`Player Profile for ${player.name}`} className="min-w-0">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-x-8 gap-y-6 items-start min-w-0">
        {/* The season card: the hero of the page. It turns over to the stats behind its six numbers. */}
        <div className="lg:col-span-4 lg:sticky lg:top-20 min-w-0">
          <div className="mx-auto w-full max-w-[340px]">
            <PlayerCard card={card} flippable animate from="left" />
            <div className="mt-4 flex items-center gap-2">{actions}</div>
          </div>
        </div>

        <div className="lg:col-span-8 flex flex-col gap-5 min-w-0">
          {/* Who this is and the one thing the numbers say loudest */}
          <header className="bg-surface border border-line rounded-2xl overflow-hidden min-w-0">
            <div className="px-5 sm:px-7 pt-5 sm:pt-6 pb-5 sm:pb-6">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-body text-ink-3 tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-ink font-semibold">
                  <ClubBadge squad={player.squad} size={16} />
                  {formatShortClubName(player.squad)}
                </span>
                <span aria-hidden="true" className="text-ink-4">·</span>
                <span>{player.league}</span>
                <span aria-hidden="true" className="text-ink-4">·</span>
                <span>
                  {player.pos.label || GROUP_NAME[player.roleGroup]}
                  {player.age !== null && ` · ${player.age}`}
                  {` · ${player.nationCode}`}
                </span>
              </div>

              <h1 className="font-editorial text-name sm:text-hero text-ink mt-3 break-words">{player.name}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-1 text-lead text-ink-2 tabular-nums">
                <span>{ranked ? `${RARITY_LABEL[card.rarity]} card` : 'Season card'}</span>
                {card.roleScore !== null && (
                  <>
                    <span aria-hidden="true" className="text-ink-4"> · </span>
                    <span className={player.qualified ? 'text-ink font-medium' : 'text-ink-3'}>
                      {card.roleScore} OVR{!player.qualified && ' (early)'}
                    </span>
                  </>
                )}
                {card.archetype && (
                  <>
                    <span aria-hidden="true" className="text-ink-4"> · </span>
                    <span className="text-ink font-medium">{card.archetype}</span>
                  </>
                )}
                {card.roleScore !== null && (
                  <InfoPopover title="How the overall works" align="left" className="ml-1">
                    <p>
                      The big number on the card is the role score: the player&apos;s average percentile across the
                      skills a {GROUP_NAME[player.roleGroup].toLowerCase()} is judged on, against {peerLabel}.
                    </p>
                    <p>
                      50 is the median player and 72 is the top 5%, so it reads lower than a video-game rating. The
                      card&apos;s finish comes from it: Rare from 50, Elite from 62, Icon from 72.
                    </p>
                    <p>
                      The six stats on the card are ranked differently, against every{' '}
                      {player.roleGroup === 'GK' ? 'goalkeeper' : 'outfield player'} in the competition, so a
                      striker out-shoots a centre-back. They are for display only and never decide a head-to-head.
                    </p>
                    {!player.qualified && (
                      <p>
                        Under the minutes bar the overall is an early read and the card stays Base.
                      </p>
                    )}
                  </InfoPopover>
                )}
              </div>

              {/* The claim: the page's one bright element */}
              {claim ? (
                <p className="mt-5">
                  <span className="block font-editorial text-hero sm:text-score text-signal">{claim.kicker}</span>
                  <span className="block text-lead text-ink-2 mt-1.5">{claim.line}</span>
                </p>
              ) : ranked && !player.qualified ? (
                <p className="mt-5 text-body text-ink-3 max-w-[60ch]">
                  An early read: {player.minutes.toLocaleString('en-US')} of the{' '}
                  {player.minMinutes.toLocaleString('en-US')} {minutesWord} minutes needed for a ranking, so the
                  card stays Base and makes no claim.
                </p>
              ) : !ranked ? (
                <p className="mt-5 text-body text-ink-3 max-w-[60ch]">
                  All competitions counts club matches only
                  {player.allx && Object.keys(player.allx.byComp).length > 0 && (
                    <>
                      :{' '}
                      {Object.entries(player.allx.byComp)
                        .sort((a, b) => b[1] - a[1])
                        .map(([name, n]) => `${name} ${n}`)
                        .join(' · ')}
                    </>
                  )}
                  . FotMob&apos;s match logs carry goals, assists, cards and ratings, so nothing here is ranked.
                  {player.allx?.truncated && ' The log is capped, so early-season matches may be missing.'}
                </p>
              ) : null}

              {/* Competition, and who the rankings are against */}
              {(player.scopes.length > 1 || poolToggle) && (
                <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
                  {player.scopes.length > 1 && (
                    <SelectMenu
                      ariaLabel="Competition"
                      value={combined ? 'all' : player.comp}
                      onChange={onSelectComp}
                      // All competitions first: it is where a profile opens.
                      options={[...player.scopes]
                        .sort((x, y) => Number(y === 'all') - Number(x === 'all'))
                        .map((key) => ({
                          value: key,
                          label: compLabelOf(key),
                          description: key === 'all' ? 'League and Champions League combined' : undefined,
                          icon: <CompIcon comp={key} />,
                        }))}
                      className="w-auto"
                    />
                  )}
                  {poolToggle && (
                    <div className="flex items-center gap-2.5">
                      <span className="text-xs text-ink-3">Ranked against</span>
                      <Segmented
                        ariaLabel="Ranked against"
                        value={poolChoice}
                        onChange={setAgainst}
                        options={[
                          { value: 'own', label: player.league },
                          { value: 'big5', label: 'Big 5 leagues' },
                        ]}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* The sample behind every number on the page */}
              <div className="mt-5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-body text-ink-2 tabular-nums">
                  <span>
                    <span className="text-ink font-semibold">{player.minutes.toLocaleString('en-US')}</span>
                    {ranked ? ` of ${minutes.totalPossible.toLocaleString('en-US')} minutes` : ' minutes'}
                  </span>
                  <span aria-hidden="true" className="text-ink-4">·</span>
                  <span>
                    <span className="text-ink font-semibold">{player.matchesPlayed}</span>{' '}
                    {player.matchesPlayed === 1 ? 'game' : 'games'}
                  </span>
                  {ranked && !player.qualified && (
                    <span
                      title={`Rankings settle at ${player.minMinutes.toLocaleString('en-US')} ${minutesWord} minutes`}
                      className="inline-flex items-center h-5 px-2 rounded-full border border-line-strong text-meta font-medium text-ink-2"
                    >
                      Early read · low sample
                    </span>
                  )}
                </div>
                {/* The club's possible minutes are only known per competition */}
                {ranked && (
                  <div
                    role="img"
                    aria-label={`${player.minutes.toLocaleString('en-US')} of ${minutes.totalPossible.toLocaleString('en-US')} possible minutes`}
                    className="mt-2.5 h-1 max-w-[420px] bg-raised rounded-full overflow-hidden"
                  >
                    <div className="h-full bg-ink-3 rounded-full" style={{ width: `${minutes.fillPct}%` }} />
                  </div>
                )}
              </div>
            </div>

            {/* Headline strip: three figures split by hairlines */}
            <div className="grid grid-cols-3 divide-x divide-line border-t border-line">
              {headline.map((stat) => (
                <div key={stat.label} className="px-4 py-4 sm:px-7 sm:py-5 min-w-0">
                  <div className="label-quiet text-ink-3 line-clamp-2">{stat.label}</div>
                  <div className="font-editorial text-figure sm:text-name text-ink mt-2">{stat.value}</div>
                  {stat.percentile !== null && (
                    <div className="text-meta text-ink-4 tabular-nums mt-1.5">
                      {ordinal(stat.percentile)} percentile
                    </div>
                  )}
                </div>
              ))}
            </div>
          </header>

          {/* Skills, then the stats that make and break them */}
          {ranked && card.skills.length > 0 && (
            <section
              aria-label="Strengths and weaknesses"
              className="bg-surface border border-line rounded-2xl p-5 sm:p-6 min-w-0"
            >
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-line">
                <div className="min-w-0">
                  <h2 className="text-title font-medium text-ink">Strengths and weaknesses</h2>
                  <p className="text-xs text-ink-3 mt-1">Ranked among {peerLabel}, on per-90 rates</p>
                </div>
                <InfoPopover title="How to read the bars">
                  <p>
                    Each bar shows how the player ranks against other {peerLabel}. Bars grow from the dashed
                    halfway line, which marks the median player: right is above, left is below.
                  </p>
                  <p>
                    A skill is the average of its stats. Peers play in {peerLeaguePhrase(player, poolChoice)} and
                    need at least {player.minMinutes.toLocaleString('en-US')} {minutesWord} minutes to count.
                  </p>
                  <p>
                    The card&apos;s finish comes from the same rankings: Rare, Elite and Icon cards are the
                    top half, the top fifth and the top twentieth of players.
                  </p>
                </InfoPopover>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6 pt-4">
                <div className="min-w-0">
                  <h3 className="label-quiet text-ink-3">Skills</h3>
                  <ul className="mt-2 space-y-2.5">
                    {card.skills.map((s) => (
                      <li
                        key={s.skill}
                        className="grid grid-cols-[minmax(0,7.5rem)_1fr_1.75rem] items-center gap-3 text-body tabular-nums"
                      >
                        <span className="truncate text-ink-2">{s.name}</span>
                        <PercentileBar pct={s.pct} />
                        <span className="text-right font-semibold text-ink">{s.pct}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="min-w-0 space-y-5">
                  {card.strengths.length > 0 && (
                    <div>
                      <h3 className="label-quiet text-ink-3">Strengths</h3>
                      <ul className="mt-1 divide-y divide-line-soft">
                        {card.strengths.map((s) => (
                          <StandingRow key={s.id} stat={s} />
                        ))}
                      </ul>
                    </div>
                  )}
                  {card.weaknesses.length > 0 && (
                    <div>
                      <h3 className="label-quiet text-ink-3">Weaknesses</h3>
                      <ul className="mt-1 divide-y divide-line-soft">
                        {card.weaknesses.map((s) => (
                          <StandingRow key={s.id} stat={s} />
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* The six card stats opened up, then the position radar */}
          {card.faceKind === 'ranked' && (
            <section aria-label="Attributes" className="bg-surface border border-line rounded-2xl p-5 sm:p-6 min-w-0">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-line">
                <div className="min-w-0">
                  <h2 className="text-title font-medium text-ink">Attributes</h2>
                  <p className="text-xs text-ink-3 mt-1">
                    The card&apos;s six stats, ranked among {card.facePeerLabel}. Display only, never scored
                  </p>
                </div>
                <InfoPopover title="How the card stats work">
                  <p>
                    Each of the six is the average percentile of the stats under it, taken skill by skill so a skill
                    with more stats does not count more. Stats under their minimum sample drop out.
                  </p>
                  <p>
                    They are ranked against every {player.roleGroup === 'GK' ? 'goalkeeper' : 'outfield player'},
                    not just the player&apos;s position, so they compare across the pitch the way a game card does.
                    The overall and the strengths above stay within the position.
                  </p>
                  {player.roleGroup !== 'GK' && (
                    <p>FotMob has no speed data, so the first slot is pressing (PRS) rather than pace.</p>
                  )}
                </InfoPopover>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-x-8 gap-y-5 pt-4">
                {card.face.map((f) => (
                  <div key={f.id} className="min-w-0">
                    <h3 className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate">
                        <span className="font-editorial text-figure text-ink">{f.label}</span>
                        <span className="ml-2 text-xs text-ink-3">{f.name}</span>
                      </span>
                      <span className="font-editorial text-figure text-ink tabular-nums">{f.value}</span>
                    </h3>
                    {f.details.length > 0 ? (
                      <ul className="mt-1 divide-y divide-line-soft">
                        {f.details.map((s) => (
                          <StandingRow key={s.id} stat={s} />
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-xs text-ink-4">No data in this competition.</p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {ranked && radarPoints.length >= 3 && (
            <section aria-label="Position profile" className="bg-surface border border-line rounded-2xl p-4 sm:p-6 min-w-0">
              <div className="pb-3 border-b border-line mb-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-title font-medium text-ink">Position profile</h2>
                  <p className="text-xs text-ink-3 mt-1">Percentiles among {peerLabel}, on per-90 rates</p>
                </div>
              </div>
              <div className="mx-auto max-w-[420px]">
                <RadarPlot points={radarPoints} nameA={player.lastName} showLegend={false} />
              </div>
            </section>
          )}

          {/* Form: recent matches from the match log */}
          <FormStrip player={player} />

          {/* Where the shots came from */}
          {ranked && player.roleGroup !== 'GK' && <ShotMap player={combined ? basePlayer : player} />}

          {/* Full stats: every number, closed until asked for */}
          <section aria-label="Full stats" className="bg-surface border border-line rounded-2xl overflow-hidden min-w-0">
            <button
              type="button"
              onClick={() => setStatsOpen((v) => !v)}
              aria-expanded={statsOpen}
              aria-controls="full-stats"
              className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-overlay/70 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-signal/60"
            >
              <span className="min-w-0">
                <span className="block text-title font-medium text-ink">Full stats</span>
                <span className="block text-xs text-ink-3 mt-1">{player.compLabel}, 2026/27 season</span>
              </span>
              <span className="flex items-center gap-2 shrink-0">
                <span className="px-2 py-0.5 rounded-full bg-sunken border border-line text-meta font-medium text-ink-3 tabular-nums">
                  {statCount}
                </span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${statsOpen ? 'rotate-180 text-ink' : 'text-ink-3'}`}
                  strokeWidth={1.75}
                />
              </span>
            </button>

            {statsOpen && (
              <div id="full-stats" className="border-t border-line px-3 sm:px-3.5 pb-4">
                <div className="px-2 sm:px-2.5 pt-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-ink-3 max-w-[48ch]">
                    {ranked
                      ? 'Rankings always use per-90 rates, even when you are viewing season totals.'
                      : 'Season totals from the match logs. Nothing here is ranked.'}
                  </p>
                  <Segmented
                    ariaLabel="Season performance stat display mode"
                    value={mode}
                    onChange={setMode}
                    options={[
                      { value: 'total', label: 'Totals' },
                      { value: 'per90', label: 'Per 90' },
                    ]}
                  />
                </div>

                <div className="mt-2 divide-y divide-line">
                  {categoryEvaluations.map((cat) => (
                    <div key={cat.id} className="pt-3 pb-3 last:pb-0">
                      <div className="px-2 sm:px-2.5 mb-1">
                        <h3 className="label-quiet text-ink-3">{cat.title}</h3>
                        {cat.note && <p className="text-xs text-ink-4 mt-0.5">{cat.note}</p>}
                      </div>
                      <ul>
                        {cat.rows.map((ev) => {
                          const rankedRow = ev.percentile !== null && !cat.neutral;
                          return (
                            <li
                              key={ev.metric.id}
                              className="px-2 sm:px-2.5 py-2.5 grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_5rem_minmax(0,11rem)_2.25rem] items-center gap-x-3 gap-y-2 text-body tabular-nums"
                            >
                              <span
                                title={`${ev.metric.short} · ${ev.metric.description}`}
                                className="min-w-0 leading-snug text-ink sm:truncate"
                              >
                                {metricLabel(ev.metric, mode)}
                              </span>
                              <span className="text-right font-medium text-ink">{ev.formattedValue}</span>
                              {ranked && (
                                <>
                                  <PercentileBar pct={rankedRow ? ev.percentile : null} />
                                  <span
                                    className="text-right text-ink-3"
                                    aria-label={rankedRow ? `${ordinal(ev.percentile!)} percentile` : 'Not ranked'}
                                  >
                                    {rankedRow ? ev.percentile : ''}
                                  </span>
                                </>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Compare against: the closest profiles and the position's best */}
          {comparePeers.length > 0 && (
            <section aria-label="Compare against" className="bg-surface border border-line rounded-2xl p-5 sm:p-6 min-w-0">
              <h2 className="text-title font-medium text-ink">Compare against</h2>
              <p className="text-xs text-ink-3 mt-1">The closest profiles, then the best in the position</p>
              <ul className="mt-4 -mx-5 sm:-mx-6 px-5 sm:px-6 flex gap-3 overflow-x-auto pb-2 snap-x">
                {comparePeers.map((peer) => (
                  <li key={peer.id} className="w-[148px] shrink-0 snap-start">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(peer)}
                      aria-label={`Open ${peer.name}`}
                      className="block w-full text-left rounded-2xl transition-transform duration-150 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                    >
                      <PlayerCard card={cardFor(peer)} density="tile" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onComparePlayer(player, peer)}
                      aria-label={`Compare with ${peer.name}`}
                      className="mt-2 w-full min-h-[44px] sm:min-h-9 px-3 text-xs font-medium text-ink bg-raised hover:bg-hover border border-line hover:border-line-hover rounded-lg transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                    >
                      Compare
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </section>
  );
}
