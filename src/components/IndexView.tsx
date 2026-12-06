import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  RotateCcw,
  Scale,
  X,
} from 'lucide-react';
import { formatShortClubName } from '../lib/csvAdapter';
import { getMetricValue } from '../lib/statsEngine';
import { getPlayers } from '../services/playerRepository';
import type {
  FilterMetadata,
  MetricDefinition,
  Player,
} from '../types/player';
import { ChartTabBar, RACE_CHARTS, RaceChart, type HomeChartTab } from './RaceCharts';
import { SCATTER_PRESETS, ScatterPlot, type ScatterPresetId } from './ScatterPlot';
import { ClubBadge } from './ClubBadge';
import { PlayerAvatar } from './PlayerAvatar';
import { SelectMenu, type SelectOption } from './SelectMenu';
import { MatchupTeaser } from './MatchupTeaser';
import type { SuggestedMatchup } from '../lib/homeMatchups';

interface IndexViewProps {
  metricsById: Record<string, MetricDefinition>;
  metadata: FilterMetadata;
  compareTray: Player[];
  onOpenProfile: (player: Player) => void;
  onToggleCompare: (player: Player) => void;
  onRemoveFromTray: (playerId: string) => void;
  onClearTray: () => void;
  onLaunchVs: () => void;
  /** The leading pair in each position, shown as rotating posters above the debates. */
  suggestedMatchups: SuggestedMatchup[];
  onOpenSuggested: (matchup: SuggestedMatchup) => void;
}

interface LeaderboardCardDef {
  id: 'scorers' | 'creators' | 'defenders' | 'goalkeepers';
  title: string;
  targetChart: HomeChartTab;
  items: Array<{ player: Player; value: number }>;
}

const formatBoardValue = (value: number) => Math.round(value).toLocaleString('en-US');

/**
 * One column of the League leaders band: the leader gets the display face
 * and a headline figure, the chasing four sit below as plain rows.
 */
function LeaderColumn({
  card,
  onOpenProfile,
  onExplore,
}: {
  card: LeaderboardCardDef;
  onOpenProfile: (player: Player) => void;
  onExplore: (card: LeaderboardCardDef) => void;
}) {
  const [leader, ...chasers] = card.items;

  return (
    <article className="bg-surface flex flex-col min-w-0 px-2 pt-4 pb-2">
      <h3 className="px-2 text-lead font-medium text-ink truncate">{card.title}</h3>

      {!leader ? (
        <div className="flex-1 px-2 py-8 text-center text-xs text-ink-4">
          No qualifying players
        </div>
      ) : (
        <div className="flex-1 mt-2">
          <button
            type="button"
            onClick={() => onOpenProfile(leader.player)}
            className="group w-full flex items-center gap-3 text-left rounded-lg px-2 py-3 hover:bg-raised transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
          >
            <PlayerAvatar player={leader.player} size={48} />
            <div className="min-w-0 flex-1">
              <div className="font-editorial text-title text-ink leading-[1.05] truncate">
                {leader.player.name}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-ink-3 mt-1 min-w-0">
                <ClubBadge squad={leader.player.squad} size={12} />
                <span className="truncate">{formatShortClubName(leader.player.squad)}</span>
              </div>
            </div>
            <span className="font-editorial text-name text-ink leading-[0.85] shrink-0">
              {formatBoardValue(leader.value)}
            </span>
          </button>

          <div className="border-t border-line-soft mt-1 pt-1">
            {chasers.map((item, index) => (
              <button
                key={item.player.id}
                type="button"
                onClick={() => onOpenProfile(item.player)}
                className="group w-full h-11 px-2 flex items-center gap-3 text-left rounded-lg hover:bg-raised transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
              >
                <span className="text-meta text-ink-4 tabular-nums w-3 shrink-0">
                  {index + 2}
                </span>
                <PlayerAvatar player={item.player} size={28} />
                <div className="min-w-0 flex-1 flex items-baseline gap-2">
                  <span className="text-body font-medium text-ink truncate">
                    {item.player.name}
                  </span>
                  <span className="text-meta text-ink-4 truncate shrink-[2]">
                    {formatShortClubName(item.player.squad)}
                  </span>
                </div>
                <span className="text-body font-medium text-ink tabular-nums text-right shrink-0">
                  {formatBoardValue(item.value)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => onExplore(card)}
        className="self-start inline-flex items-center gap-1 h-11 sm:h-9 px-2 mt-1 text-xs font-medium text-ink-3 hover:text-ink transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 rounded-lg"
      >
        <span>See the full chart</span>
        <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
      </button>
    </article>
  );
}

export function IndexView({
  metricsById,
  metadata,
  compareTray,
  onOpenProfile,
  onToggleCompare,
  onRemoveFromTray,
  onClearTray,
  onLaunchVs,
  suggestedMatchups,
  onOpenSuggested,
}: IndexViewProps) {
  const [search, setSearch] = useState('');
  const [league, setLeague] = useState<string>('ALL');
  const [squad, setSquad] = useState<string>('ALL');

  const [scatterPreset, setScatterPreset] = useState<ScatterPresetId>('scorers_creators');
  const [chartTab, setChartTab] = useState<HomeChartTab>('ga');
  const [mobileBoardId, setMobileBoardId] = useState<LeaderboardCardDef['id']>('scorers');
  const [isPointerOverTray, setIsPointerOverTray] = useState(false);

  const [poolPlayers, setPoolPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);

  const chartSectionRef = useRef<HTMLDivElement>(null);

  const availableSquads = useMemo(() => {
    if (league === 'ALL') return metadata.squads;
    return metadata.squadsByLeague[league] || [];
  }, [league, metadata]);

  const leagueOptions = useMemo<SelectOption<string>[]>(
    () => [
      { value: 'ALL', label: 'All leagues' },
      ...metadata.leagues.map((lg) => ({ value: lg, label: lg })),
    ],
    [metadata.leagues]
  );

  const squadOptions = useMemo<SelectOption<string>[]>(
    () => [
      { value: 'ALL', label: 'All clubs' },
      ...availableSquads.map((sq) => ({
        value: sq,
        label: formatShortClubName(sq),
      })),
    ],
    [availableSquads]
  );

  useEffect(() => {
    if (squad !== 'ALL' && !availableSquads.includes(squad)) {
      setSquad('ALL');
    }
  }, [league, squad, availableSquads]);

  useEffect(() => {
    if (compareTray.length === 0) {
      setIsPointerOverTray(false);
    }
  }, [compareTray.length]);

  // Fetch pool across all roles respecting league and club filters (no role or minutes filter on Index)
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getPlayers({
      roleGroup: 'ALL',
      league,
      squad,
      minMinutes: 0,
      sortBy: 'npGoalContrib',
      sortDirection: 'desc',
      mode: 'total',
    })
      .then((list) => {
        if (!cancelled) setPoolPlayers(list);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [league, squad]);

  // Determine active plotted count (for filtered subtitle) matching the scatter preset's scope & cap
  const plottedCount = useMemo(() => {
    const config = SCATTER_PRESETS[scatterPreset];
    const scoped = config.isGK
      ? poolPlayers.filter((p) => p.roleGroup === 'GK')
      : poolPlayers.filter((p) => p.roleGroup !== 'GK');
    const valid = scoped.filter((p) => config.getX(p) !== null && config.getY(p) !== null);
    return Math.min(config.limit, valid.length);
  }, [poolPlayers, scatterPreset]);

  const searchMatchCount = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return 0;
    const config = SCATTER_PRESETS[scatterPreset];
    const scoped = config.isGK
      ? poolPlayers.filter((p) => p.roleGroup === 'GK')
      : poolPlayers.filter((p) => p.roleGroup !== 'GK');

    const topSet = scoped
      .map((p) => {
        const x = config.getX(p);
        const y = config.getY(p);
        if (x === null || y === null) return null;
        return { p, score: config.getRankScore(p, x, y), x, y };
      })
      .filter((item): item is { p: Player; score: number; x: number; y: number } => item !== null)
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.x !== a.x) return b.x - a.x;
        return b.y - a.y;
      })
      .slice(0, config.limit);

    return topSet.filter(({ p }) => {
      const shortClub = formatShortClubName(p.squad);
      return `${p.name} ${p.squad} ${shortClub} ${p.league} ${p.roleGroup}`
        .toLowerCase()
        .includes(q);
    }).length;
  }, [poolPlayers, scatterPreset, search]);

  // Compute the 4 Leaderboard Strip cards from real data (GK excluded from outfield cards)
  const leaderboards: LeaderboardCardDef[] = useMemo(() => {
    const goalsMetric = metricsById['goals'];
    const assistsMetric = metricsById['assists'];
    const defMetric = metricsById['tklPlusInt'];

    const outfieldPool = poolPlayers.filter((p) => p.roleGroup !== 'GK');
    const gkPool = poolPlayers.filter((p) => p.roleGroup === 'GK');

    const rankTop5 = (
      pool: Player[],
      metric: MetricDefinition | undefined
    ): Array<{ player: Player; value: number }> => {
      if (!metric) return [];
      return pool
        .map((player) => ({
          player,
          value: getMetricValue(player, metric, 'total'),
        }))
        .filter((item): item is { player: Player; value: number } => item.value !== null)
        .sort((a, b) => {
          if (b.value !== a.value) return b.value - a.value;
          return b.player.minutes - a.player.minutes;
        })
        .slice(0, 5);
    };

    return [
      {
        id: 'scorers',
        title: 'Most goals',
        targetChart: 'ga',
        items: rankTop5(outfieldPool, goalsMetric),
      },
      {
        id: 'creators',
        title: 'Most assists',
        targetChart: 'ga',
        items: rankTop5(outfieldPool, assistsMetric),
      },
      {
        id: 'defenders',
        title: 'Most tackles & interceptions',
        targetChart: 'winners',
        items: rankTop5(outfieldPool, defMetric),
      },
      {
        id: 'goalkeepers',
        title: 'Most clean sheets',
        targetChart: 'keepers',
        // Same ranking as the Shot stoppers chart this column links to
        items: RACE_CHARTS.keepers
          .build(gkPool)
          .slice(0, 5)
          .map((row) => ({ player: row.player, value: row.total })),
      },
    ];
  }, [poolPlayers, metricsById]);

  const handleExploreInChart = (card: LeaderboardCardDef) => {
    setChartTab(card.targetChart);
    requestAnimationFrame(() => {
      chartSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const resetFilters = () => {
    setSearch('');
    setLeague('ALL');
    setSquad('ALL');
  };

  // Subtitle: show count ONLY when a filter narrows the list
  const isNarrowed = league !== 'ALL' || squad !== 'ALL' || search.trim() !== '';

  const subtitleCountLabel = useMemo(() => {
    if (!isNarrowed) return null;
    if (search.trim() !== '') {
      return `Showing ${searchMatchCount.toLocaleString('en-US')} ${
        searchMatchCount === 1 ? 'match' : 'matches'
      }`;
    }
    const noun = SCATTER_PRESETS[scatterPreset].isGK ? 'goalkeepers' : 'players';
    return `Showing ${plottedCount.toLocaleString('en-US')} ${noun}`;
  }, [isNarrowed, search, searchMatchCount, scatterPreset, plottedCount]);

  return (
    <section
      aria-label="Europe's Best Players and Leaderboards"
      className={`space-y-5 sm:space-y-6 ${compareTray.length > 0 ? 'pb-36 sm:pb-24' : 'pb-6'}`}
    >
      {/* 1. Header Block */}
      <div className="pb-4 sm:pb-5 border-b border-line">
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <h1 className="font-editorial text-figure sm:text-name text-ink leading-none">
            Europe&apos;s Best Players
          </h1>
          <span
            aria-label="Season 2026/27"
            className="text-body text-ink-3 tabular-nums shrink-0"
          >
            2026/27
          </span>
        </div>
        <div className="mt-3">
          <div className="flex items-center justify-between gap-3">
            <span className="label-quiet text-ink-4">Season progress</span>
            <span className="text-meta tabular-nums text-ink-3">
              {metadata.seasonProgress.pct}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Season progress"
            aria-valuenow={metadata.seasonProgress.pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuetext={`${metadata.seasonProgress.pct}% of the season elapsed, August 2026 to May 2027`}
            className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full border border-line bg-sunken"
          >
            <div
              className="h-full rounded-full bg-ink-3"
              style={{ width: `${metadata.seasonProgress.pct}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-meta tabular-nums text-ink-4 sm:text-meta">
            <span>Aug &rsquo;26</span>
            <span>May &rsquo;27</span>
          </div>
        </div>
        {chartTab === 'scatter' && subtitleCountLabel && (
          <p className="text-xs text-ink tabular-nums mt-1">
            {subtitleCountLabel}
          </p>
        )}
      </div>

      {suggestedMatchups.length > 0 && (
        <MatchupTeaser matchups={suggestedMatchups} onOpen={onOpenSuggested} />
      )}

      {/* The big debates: ranked charts first, the scatter kept as an explorer tab */}
      <div ref={chartSectionRef} className="scroll-mt-20 space-y-4 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-title font-medium text-ink">Popular debates</h2>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:flex-nowrap items-center gap-2 min-w-0">
            <SelectMenu
              value={league}
              options={leagueOptions}
              onChange={setLeague}
              ariaLabel="Filter by league"
              className="w-full sm:w-auto min-w-0"
            />

            <SelectMenu
              value={squad}
              options={squadOptions}
              onChange={setSquad}
              ariaLabel="Filter by club"
              align="end"
              className="w-full sm:w-auto sm:max-w-[180px] min-w-0"
            />

            {isNarrowed && (
              <button
                type="button"
                onClick={resetFilters}
                className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 h-11 sm:h-9 px-3 text-xs text-ink-3 hover:text-ink bg-surface border border-line hover:border-line-strong rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                title="Reset filters"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
                Reset
              </button>
            )}
          </div>
        </div>

        <ChartTabBar active={chartTab} onChange={setChartTab} />

        {chartTab === 'scatter' ? (
          <ScatterPlot
            players={poolPlayers}
            preset={scatterPreset}
            onPresetChange={setScatterPreset}
            searchQuery={search}
            onSearchChange={setSearch}
            compareTray={compareTray}
            onToggleCompare={onToggleCompare}
            suppressTooltip={isPointerOverTray}
            loading={loading}
          />
        ) : (
          <RaceChart
            chart={chartTab}
            players={poolPlayers}
            compareTray={compareTray}
            onOpenProfile={onOpenProfile}
            onToggleCompare={onToggleCompare}
            loading={loading}
          />
        )}
      </div>

      {/* League leaders: one band, four columns split by hairlines */}
      <section aria-label="Stat leaders" className="space-y-3 min-w-0">
        <h2 className="text-title font-medium text-ink">Stat leaders</h2>

        {/* Mobile: one column at a time */}
        <div className="sm:hidden space-y-3">
          <div
            role="tablist"
            aria-label="Leaderboard category"
            className="grid grid-cols-4 gap-1 p-1 bg-sunken border border-line rounded-xl"
          >
            {(
              [
                { id: 'scorers', label: 'Goals' },
                { id: 'creators', label: 'Assists' },
                { id: 'defenders', label: 'Tackles' },
                { id: 'goalkeepers', label: 'Clean sheets' },
              ] as const
            ).map((seg) => {
              const active = mobileBoardId === seg.id;
              return (
                <button
                  key={seg.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMobileBoardId(seg.id)}
                  className={`h-11 px-1.5 text-xs font-medium rounded-lg transition-colors duration-150 whitespace-nowrap truncate focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
                    active ? 'bg-raised text-ink' : 'text-ink-3 hover:text-ink'
                  }`}
                >
                  {seg.label}
                </button>
              );
            })}
          </div>

          {(() => {
            const card = leaderboards.find((c) => c.id === mobileBoardId) ?? leaderboards[0];
            if (!card) return null;
            return (
              <div className="border border-line rounded-2xl overflow-hidden">
                <LeaderColumn
                  card={card}
                  onOpenProfile={onOpenProfile}
                  onExplore={handleExploreInChart}
                />
              </div>
            );
          })()}
        </div>

        {/* Tablet and up: the gap shows the hairline colour between columns */}
        <div className="hidden sm:grid sm:grid-cols-2 xl:grid-cols-4 gap-px bg-line border border-line rounded-2xl overflow-hidden">
          {leaderboards.map((card) => (
            <LeaderColumn
              key={card.id}
              card={card}
              onOpenProfile={onOpenProfile}
              onExplore={handleExploreInChart}
            />
          ))}
        </div>
      </section>

      {/* Sticky Bottom Compare Tray */}
      {compareTray.length > 0 && (
        <div
          role="region"
          aria-label="Selected players for comparison"
          onMouseEnter={() => setIsPointerOverTray(true)}
          onMouseLeave={() => setIsPointerOverTray(false)}
          className="fixed bottom-[calc(4.75rem+max(1rem,env(safe-area-inset-bottom)))] left-1/2 -translate-x-1/2 z-40 w-[calc(100vw-2rem)] max-w-2xl px-4 py-3 bg-surface border border-line-strong rounded-2xl shadow-[0_12px_36px_rgba(0,0,0,0.6)] flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
            <Scale className="w-4 h-4 text-ink-3 shrink-0 hidden sm:block" strokeWidth={1.5} />

            {compareTray.map((p, idx) => (
              <div
                key={p.id}
                className="inline-flex items-center gap-1.5 pl-1 pr-1.5 py-1 bg-raised border border-line rounded-lg text-xs max-w-[220px]"
              >
                <PlayerAvatar player={p} size={22} />
                <span className="text-ink font-medium truncate">
                  {p.lastName}
                </span>
                <span className="text-ink-4 text-meta shrink-0">
                  {formatShortClubName(p.squad)}
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveFromTray(p.id)}
                  aria-label={`Remove ${p.name} from comparison`}
                  className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 -my-2 -mr-1 inline-flex items-center justify-center p-1 sm:p-0.5 text-ink-3 hover:text-ink rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.5} />
                </button>
                {idx === 0 && compareTray.length === 2 && (
                  <span className="sr-only">versus</span>
                )}
              </div>
            ))}

            {compareTray.length === 1 && (
              <span className="text-xs text-ink-3 truncate">
                Select 1 more player to compare
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            <button
              type="button"
              onClick={onClearTray}
              className="min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 text-xs text-ink-3 hover:text-ink rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={compareTray.length < 2}
              onClick={onLaunchVs}
              className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-medium bg-ink hover:bg-white text-signal-ink rounded-lg transition-colors duration-150 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/70"
            >
              <span>Compare</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
