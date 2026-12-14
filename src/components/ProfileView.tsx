import { useEffect, useMemo, useState } from 'react';
import type { ExportCardPayload, ProfileHeadlineStat, ProfileRadarAxis } from '../lib/cardRenderer';
import { formatShortClubName } from '../lib/clubs';
import {
  DISPLAY_METRICS,
  GROUP_NAME,
  formatMetric,
  howCounted,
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
  type Skill,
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
  type SeasonCard,
} from '../services/playerRepository';
import type { MetricEvaluation, PercentileProfile, Player, StatMode } from '../types/player';
import { getMinutesBreakdown } from '../lib/minutes';
import { buildClaim } from '../lib/poster';
import { ClubBadge } from './ClubBadge';
import { FormStrip } from './FormStrip';
import { InfoPopover } from './InfoPopover';
import { PercentileBar, ordinal } from './PercentileBar';
import { PlayerCard } from './PlayerCard';
import { RadarPlot, type RadarAxisPoint } from './RadarPlot';
import { CompIcon } from './CompIcon';
import { SeasonTally } from './SeasonTally';
import { Segmented } from './Segmented';
import { SelectMenu } from './SelectMenu';
import { ShotMap } from './ShotMap';
import { VsEmblemIcon } from './VsEmblemIcon';
import {
  CardIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  LinkIcon,
  RadarChartIcon,
  RankChartIcon,
  ShareIcon,
  TableIcon,
  UsersIcon,
  skillIcons,
  statIcons,
  type IconComponent,
  type StatFamily,
} from './icons';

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

/** The card's finish as a colour for the page's pills; Base is lifted so it reads on the dark page. */
const RARITY_ACCENT: Record<SeasonCard['rarity'], string> = {
  base: '#b9b8b1',
  rare: '#c3cad6',
  elite: '#dcb450',
  icon: '#9fe3d8',
};

/** A chip tinted with the card's colour. */
function accentChip(accent: string) {
  return {
    color: accent,
    backgroundColor: `color-mix(in srgb, ${accent} 14%, transparent)`,
    borderColor: `color-mix(in srgb, ${accent} 40%, transparent)`,
  };
}

/** The stat family a skill's stats belong to, for the icon beside a headline stat. */
const FAMILY_OF_SKILL: Record<Skill, StatFamily> = {
  scoring: 'goals',
  chanceGetting: 'shots',
  shotQuality: 'accuracy',
  creation: 'creation',
  carrying: 'dribbling',
  progression: 'passing',
  security: 'passing',
  pressing: 'pressing',
  ballWinning: 'tackles',
  duels: 'duels',
  boxDefending: 'defending',
  aerial: 'aerial',
  containment: 'defending',
  shotStopping: 'goalkeeping',
  claiming: 'goalkeeping',
  sweeping: 'goalkeeping',
  distribution: 'passing',
};

function statIconOf(def: MetricDef): IconComponent {
  if (def.id === 'assists' || def.id === 'xa') return statIcons.assists;
  if (def.id === 'rating') return statIcons.rating;
  return statIcons[FAMILY_OF_SKILL[def.skill]];
}

/** One icon per section of the full stats (the section ids of lib/metrics). */
const SECTION_ICON: Record<string, IconComponent> = {
  scoring: statIcons.goals,
  shooting: statIcons.shots,
  creating: statIcons.creation,
  onBall: statIcons.dribbling,
  defending: statIcons.defending,
  discipline: statIcons.discipline,
  overall: statIcons.rating,
  shotStopping: statIcons.goalkeeping,
  keeping: statIcons.defending,
  command: skillIcons.claiming,
  distribution: statIcons.passing,
};

/** One ranked stat as a row: name, value, bar from the halfway line, percentile. */
function StandingRow({ stat }: { stat: CardStat }) {
  return (
    <li className="py-2">
      <div className="flex items-baseline justify-between gap-3 text-body tabular-nums">
        <span className="min-w-0 truncate text-ink-2">{stat.label}</span>
        <span className="shrink-0 text-ink-3">
          {stat.value}
          <span className="ml-2 pf-fig">{stat.pct !== null ? ordinal(stat.pct) : '–'}</span>
        </span>
      </div>
      <PercentileBar pct={stat.pct} className="mt-2" />
    </li>
  );
}

/** Copies the page address, which always names the player on screen. */
function CopyLink() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this link', window.location.href);
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      aria-label="Copy link"
      title={copied ? 'Link copied' : 'Copy link'}
      className="btn btn-secondary btn-lg btn-icon"
    >
      {copied ? <CheckIcon className="text-signal" /> : <LinkIcon />}
      <span aria-live="polite" className="sr-only">
        {copied ? 'Link copied' : ''}
      </span>
    </button>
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
  const accent = RARITY_ACCENT[card.rarity];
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
      const rating = { label: 'Average rating', value: formatValue(line.rating, 'decimal2'), Icon: statIcons.rating };
      const plain = (label: string, n: number, Icon: IconComponent) => ({ label, value: n.toLocaleString('en-US'), Icon });
      return player.roleGroup === 'GK'
        ? [
            plain('Player of the match', player.allx?.potm ?? 0, statIcons.potm),
            plain('Yellow cards', line.yellow, statIcons.discipline),
            rating,
          ]
        : [plain('Goals', line.goals, statIcons.goals), plain('Assists', line.assists, statIcons.assists), rating];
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
        Icon: statIconOf(def),
      };
    });
  }, [player, pool, ranked]);
  const headlineStats: ProfileHeadlineStat[] = headline.map(({ label, value }) => ({ label, value }));

  // The player's best real ranking: the headline of the share card. It is not printed on the page.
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


  const num = (v: number) => v.toLocaleString('en-US');
  // Where rankings start on the minutes bar, when the club has played enough for it to fit.
  const barTick =
    ranked && minutes.totalPossible > 0 && player.minMinutes < minutes.totalPossible
      ? (player.minMinutes / minutes.totalPossible) * 100
      : null;

  // Compare is the hero action and leads to VS with the opponent slot open; Share and the link sit beside it.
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
          className="btn btn-secondary btn-lg"
        >
          <ShareIcon />
          <span>Share</span>
        </button>
      )}

      <button type="button" onClick={() => onComparePlayer(player)} aria-label={`Compare ${player.name} head to head`} title="Head to head" className="btn btn-signal btn-lg pf-vs">
        <span aria-hidden="true" className="pf-vs-mark">
          <VsEmblemIcon />
        </span>
      </button>

      <CopyLink />
    </>
  );

  return (
    <section aria-label={`Player Profile for ${player.name}`} className="min-w-0">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-x-8 gap-y-6 items-start min-w-0">
        {/* The season card: the hero of the page. It turns over to the stats behind its six numbers. */}
        <div className="lg:col-span-4 lg:sticky lg:top-20 min-w-0">
          <div className="mx-auto w-full max-w-[340px]">
            <PlayerCard card={card} flippable animate from="left" />
            <div className="pf-actions">{actions}</div>
          </div>
        </div>

        <div className="lg:col-span-8 flex flex-col gap-5 min-w-0">
          {/* Who this is, the season at a glance and the three headline stats */}
          <header className="panel min-w-0">
            <div className="panel-pad">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-body text-ink-3 tabular-nums">
                <span className="inline-flex items-center gap-1.5 pf-fig">
                  <ClubBadge squad={player.squad} size={16} />
                  {formatShortClubName(player.squad)}
                </span>
                <span aria-hidden="true" className="pf-sep">·</span>
                <span>{player.league}</span>
                <span aria-hidden="true" className="pf-sep">·</span>
                <span>{player.pos.label || GROUP_NAME[player.roleGroup]}</span>
                {player.age !== null && (
                  <>
                    <span aria-hidden="true" className="pf-sep">·</span>
                    <span>
                      <span className="sr-only">Age </span>
                      {player.age}
                    </span>
                  </>
                )}
                <span aria-hidden="true" className="pf-sep">·</span>
                <span>{player.nationCode}</span>
              </div>

              <h1 className="font-editorial text-name sm:text-hero text-ink mt-3 break-words">{player.name}</h1>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="chip" style={accentChip(accent)}>
                  <CardIcon />
                  {ranked ? RARITY_LABEL[card.rarity] : 'Season card'}
                </span>
                {card.archetype && <span className="chip">{card.archetype}</span>}
                {ranked && (
                  <InfoPopover title="How the card tier works" align="left">
                    <p>
                      The tier comes from the player&apos;s average percentile across the skills a{' '}
                      {GROUP_NAME[player.roleGroup].toLowerCase()} is judged on, against {peerLabel}.
                    </p>
                    <p>
                      Rare starts at the median, Elite is about the top fifth and Icon about the top 5%. Under
                      the minutes bar a card stays Base.
                    </p>
                    {card.archetype && <p>The tag beside the tier comes from the player&apos;s two best skills.</p>}
                  </InfoPopover>
                )}
              </div>

              {/* The season at a glance, every competition; the breakdown picks the stats below */}
              <div className="mt-5">
                <SeasonTally player={basePlayer} comp={player.comp} onSelectComp={onSelectComp} accent={accent} />
              </div>

              {/* Competition, and who the rankings are against */}
              {(player.scopes.length > 1 || poolToggle) && (
                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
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
                      <span className="section-kicker">Ranked against</span>
                      <Segmented
                        ariaLabel="Ranked against"
                        value={poolChoice}
                        onChange={setAgainst}
                        accent={accent}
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
              <div className="pf-sample mt-5">
                <div className="pf-sample-head">
                  <span className="pf-sample-label">
                    <span className="section-kicker truncate">{player.compLabel}</span>
                    {ranked && (
                      <InfoPopover title="The minutes bar" align="left">
                        <p>
                          Minutes played out of the minutes {formatShortClubName(player.squad)} have played in
                          this competition.
                        </p>
                        <p>
                          A ranking needs {num(player.minMinutes)} {minutesWord} minutes
                          {barTick !== null && ', the upright mark on the bar'}. Below it the numbers are shown
                          from a small sample and the card stays Base.
                        </p>
                      </InfoPopover>
                    )}
                  </span>
                  <span className="pf-sample-figs">
                    <span>
                      <span className="pf-fig">{num(player.minutes)}</span>
                      {ranked && (
                        <>
                          <span className="pf-sep"> / </span>
                          <span className="pf-fig">{num(minutes.totalPossible)}</span>
                        </>
                      )}{' '}
                      min
                    </span>
                    <span aria-hidden="true" className="pf-sep">·</span>
                    <span>
                      <span className="pf-fig">{player.matchesPlayed}</span>{' '}
                      {player.matchesPlayed === 1 ? 'game' : 'games'}
                    </span>
                  </span>
                </div>
                {/* The club's possible minutes are only known per competition */}
                {ranked && (
                  <div
                    role="img"
                    aria-label={`${num(player.minutes)} of ${num(minutes.totalPossible)} possible minutes; rankings start at ${num(player.minMinutes)}`}
                    className="pf-minutes"
                  >
                    <div className="pf-minutes-bed">
                      <div className="pf-minutes-bar" style={{ width: `${minutes.fillPct}%` }} />
                      {barTick !== null && <span className="pf-minutes-tick" style={{ left: `${barTick}%` }} />}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* The three headline stats */}
            <dl className="pf-band rounded-b-[inherit]">
              {headline.map(({ label, value, Icon }) => (
                <div key={label} className="pf-band-cell flex flex-col">
                  <Icon className="pf-band-icon" />
                  <dd className="pf-band-value order-1">{value}</dd>
                  <dt className="section-kicker pf-band-label order-2 line-clamp-3">{label}</dt>
                </div>
              ))}
            </dl>
          </header>

          {/* Skills, then the stats that make and break them */}
          {ranked && card.skills.length > 0 && (
            <section aria-label="Strengths and weaknesses" className="panel panel-pad min-w-0">
              <div className="pf-head">
                <h2 className="section-title section-title-sm pf-title">
                  <RankChartIcon />
                  <span className="truncate">Strengths and weaknesses</span>
                </h2>
                <InfoPopover title="Percentiles and peers">
                  <p>
                    A percentile is the share of peers the player is ahead of: 80 means better than 80 in
                    every 100. Bars grow from the dashed halfway line, the median player.
                  </p>
                  <p>
                    The peers are {peerLabel}, playing in {peerLeaguePhrase(player, poolChoice)}, with at least{' '}
                    {num(player.minMinutes)} {minutesWord} minutes. Everything is ranked on per-90 rates.
                  </p>
                  <p>A skill is the average of the stats under it.</p>
                </InfoPopover>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6 mt-4">
                <div className="min-w-0">
                  <h3 className="section-kicker">Skills</h3>
                  <ul className="mt-3 space-y-3">
                    {card.skills.map((s) => {
                      const SkillIcon = skillIcons[s.skill];
                      return (
                        <li
                          key={s.skill}
                          className="grid grid-cols-[minmax(0,8.5rem)_1fr_1.75rem] items-center gap-3 text-body tabular-nums"
                        >
                          <span className="pf-label text-ink-2">
                            <SkillIcon />
                            <span className="truncate">{s.name}</span>
                          </span>
                          <PercentileBar pct={s.pct} />
                          <span className="text-right pf-fig">{s.pct}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div className="min-w-0 space-y-5">
                  {card.strengths.length > 0 && (
                    <div>
                      <h3 className="section-kicker">Strengths</h3>
                      <ul className="mt-1 divide-y divide-line-soft">
                        {card.strengths.map((s) => (
                          <StandingRow key={s.id} stat={s} />
                        ))}
                      </ul>
                    </div>
                  )}
                  {card.weaknesses.length > 0 && (
                    <div>
                      <h3 className="section-kicker">Weaknesses</h3>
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

          {/* The six card stats opened up */}
          {card.faceKind === 'ranked' && (
            <section aria-label="Card stats" className="panel panel-pad min-w-0">
              <div className="pf-head">
                <h2 className="section-title section-title-sm pf-title">
                  <CardIcon />
                  <span className="truncate">Card stats</span>
                </h2>
                <InfoPopover title="How the card stats work">
                  <p>
                    Each of the six numbers on the card is the average percentile of the stats listed under
                    it. Stats under their minimum sample drop out.
                  </p>
                  <p>
                    They are ranked among {card.facePeerLabel}
                    {player.roleGroup !== 'GK' &&
                      ': every outfield player, not just the position, so cards compare across the pitch'}
                    . They are for display and never decide the tier.
                  </p>
                  {player.roleGroup !== 'GK' && (
                    <p>
                      The first slot is accuracy (ACC): how often shots and passes come off. FotMob has no
                      speed data, so there is no pace stat.
                    </p>
                  )}
                </InfoPopover>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-x-8 gap-y-6 mt-4">
                {card.face.map((f) => (
                  <div key={f.id} className="min-w-0">
                    <h3 className="flex items-baseline justify-between gap-3 pb-1 border-b border-line">
                      <span className="min-w-0 truncate">
                        <span className="font-editorial text-title text-ink">{f.label}</span>
                        <span className="ml-2 text-meta text-ink-3">{f.name}</span>
                      </span>
                      <span className="pf-total">{f.value}</span>
                    </h3>
                    {f.details.length > 0 ? (
                      <ul className="divide-y divide-line-soft">
                        {f.details.map((s) => (
                          <StandingRow key={s.id} stat={s} />
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-meta text-ink-3">No data</p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {ranked && radarPoints.length >= 3 && (
            <section aria-label="Position profile" className="panel panel-pad min-w-0">
              <div className="pf-head">
                <h2 className="section-title section-title-sm pf-title">
                  <RadarChartIcon />
                  <span className="truncate">Position profile</span>
                </h2>
                <InfoPopover title="How to read the radar">
                  <p>
                    One axis for each stat a {GROUP_NAME[player.roleGroup].toLowerCase()} is judged on. The
                    further out the shape reaches, the higher the percentile among {peerLabel}.
                  </p>
                  <p>
                    The dashed ring is the median player and the rim is the best in the field. Every axis is
                    phrased so that further out is better. Hover an axis for its value.
                  </p>
                </InfoPopover>
              </div>
              <div className="mx-auto max-w-[460px] mt-2">
                <RadarPlot points={radarPoints} nameA={player.lastName} usePlainLabels showLegend={false} />
              </div>
            </section>
          )}

          {/* Form: recent matches from the match log */}
          <FormStrip player={player} />

          {/* Where the shots came from */}
          {ranked && player.roleGroup !== 'GK' && <ShotMap player={combined ? basePlayer : player} />}

          {/* Full stats: every number, closed until asked for */}
          <section aria-label="Full stats" className="panel panel-pad min-w-0">
            <div className="pf-head">
              <h2 className="section-title section-title-sm pf-title">
                <TableIcon />
                <span className="truncate">Full stats</span>
              </h2>
              <div className="pf-head-tools">
                <button
                  type="button"
                  onClick={() => setStatsOpen((v) => !v)}
                  aria-expanded={statsOpen}
                  aria-controls="full-stats"
                  className="btn btn-secondary btn-sm"
                >
                  {statsOpen ? 'Hide stats' : 'Show all stats'}
                  <span className="tabular-nums text-ink-3">{statCount}</span>
                  {statsOpen ? <ChevronUpIcon /> : <ChevronDownIcon />}
                </button>
                <InfoPopover title="Full stats">
                  <p>
                    Every number FotMob publishes for the player in the {player.compLabel} this season. The
                    &quot;?&quot; beside each group says how its stats are counted.
                  </p>
                  <p>Totals are season counts. Rates such as pass accuracy are the same in both views.</p>
                  <p>
                    Per 90 divides each count by minutes played and multiplies by 90, so players with
                    different minutes compare fairly.
                  </p>
                </InfoPopover>
              </div>
            </div>

            {statsOpen && (
              <div id="full-stats" className="mt-4">
                <Segmented
                  ariaLabel="Season performance stat display mode"
                  value={mode}
                  onChange={setMode}
                  accent={accent}
                  options={[
                    { value: 'total', label: 'Totals' },
                    { value: 'per90', label: 'Per 90' },
                  ]}
                />

                <div className="mt-4 grid grid-cols-1 xl:grid-cols-2 gap-x-10 gap-y-6">
                  {categoryEvaluations.map((cat) => {
                    const SectionIcon = SECTION_ICON[cat.id] ?? TableIcon;
                    return (
                      <div key={cat.id} className="min-w-0">
                        <div className="pf-head pb-1 border-b border-line">
                          <h3 className="section-kicker pf-label">
                            <SectionIcon />
                            <span className="truncate">{cat.title}</span>
                          </h3>
                          <InfoPopover title={cat.title}>
                            <p>{cat.about}</p>
                            <dl className="space-y-2">
                              {cat.rows.map((ev) => (
                                <div key={ev.metric.id}>
                                  <dt className="pf-fig">{metricLabel(ev.metric, mode)}</dt>
                                  <dd>{howCounted(ev.metric)}</dd>
                                </div>
                              ))}
                            </dl>
                          </InfoPopover>
                        </div>
                        <dl className="divide-y divide-line-soft">
                          {cat.rows.map((ev) => (
                            <div
                              key={ev.metric.id}
                              className="py-2 flex items-baseline justify-between gap-4 text-body tabular-nums"
                            >
                              <dt className="min-w-0 text-ink-2">{metricLabel(ev.metric, mode)}</dt>
                              <dd className="shrink-0 pf-fig">{ev.formattedValue}</dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Compare against: the closest profiles and the position's best */}
          {comparePeers.length > 0 && (
            <section aria-label="Compare against" className="panel panel-pad min-w-0">
              <div className="pf-head">
                <h2 className="section-title section-title-sm pf-title">
                  <UsersIcon />
                  <span className="truncate">Compare against</span>
                </h2>
                <InfoPopover title="Compare against">
                  <p>
                    The players whose percentile profiles sit closest to this one, then the best in the
                    position. A card opens that player; Compare opens the head-to-head.
                  </p>
                </InfoPopover>
              </div>
              <ul className="mt-4 flex gap-3 overflow-x-auto overflow-y-hidden pb-4 px-1 -mx-1 pt-1 snap-x">
                {comparePeers.map((peer) => (
                  <li key={peer.id} className="w-[148px] shrink-0 snap-start">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(peer)}
                      aria-label={`Open ${peer.name}`}
                      className="pf-card-btn"
                    >
                      <PlayerCard card={cardFor(peer)} density="tile" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onComparePlayer(player, peer)}
                      aria-label={`Compare with ${peer.name}`}
                      className="btn btn-secondary btn-sm w-full mt-2.5"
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
