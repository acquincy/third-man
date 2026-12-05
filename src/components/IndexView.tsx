import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  RotateCcw,
  Scale,
  Search,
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
import { SCATTER_PRESETS, ScatterPlot, type ScatterPresetId } from './ScatterPlot';
import { SelectMenu, type SelectOption } from './SelectMenu';

interface IndexViewProps {
  metricsById: Record<string, MetricDefinition>;
  metadata: FilterMetadata;
  compareTray: Player[];
  onOpenProfile: (player: Player) => void;
  onToggleCompare: (player: Player) => void;
  onRemoveFromTray: (playerId: string) => void;
  onClearTray: () => void;
  onLaunchVs: () => void;
}

interface LeaderboardCardDef {
  id: 'scorers' | 'creators' | 'defenders' | 'goalkeepers';
  title: string;
  metricLabel: string;
  metricTooltip: string;
  targetPreset: ScatterPresetId;
  items: Array<{ player: Player; value: number }>;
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
}: IndexViewProps) {
  const [search, setSearch] = useState('');
  const [league, setLeague] = useState<string>('ALL');
  const [squad, setSquad] = useState<string>('ALL');

  const [scatterPreset, setScatterPreset] = useState<ScatterPresetId>('scorers_creators');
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
      { value: 'ALL', label: 'All Leagues' },
      ...metadata.leagues.map((lg) => ({ value: lg, label: lg })),
    ],
    [metadata.leagues]
  );

  const squadOptions = useMemo<SelectOption<string>[]>(
    () => [
      { value: 'ALL', label: 'All Clubs' },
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
    const savesMetric = metricsById['saves'];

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
        title: 'Top Scorers',
        metricLabel: 'Goals',
        metricTooltip: 'Gls · Total goals scored',
        targetPreset: 'scorers_creators',
        items: rankTop5(outfieldPool, goalsMetric),
      },
      {
        id: 'creators',
        title: 'Top Creators',
        metricLabel: 'Assists',
        metricTooltip: 'Ast · Direct goal-creating passes',
        targetPreset: 'scorers_creators',
        items: rankTop5(outfieldPool, assistsMetric),
      },
      {
        id: 'defenders',
        title: 'Best Defensive Workers',
        metricLabel: 'Tackles + interceptions',
        metricTooltip: 'Tkl+Int · Tackles won plus interceptions',
        targetPreset: 'defensive',
        items: rankTop5(outfieldPool, defMetric),
      },
      {
        id: 'goalkeepers',
        title: 'Top Goalkeepers',
        metricLabel: 'Saves',
        metricTooltip: 'Saves · Total shots on target stopped',
        targetPreset: 'gk_saves_pct',
        items: rankTop5(gkPool, savesMetric),
      },
    ];
  }, [poolPlayers, metricsById]);

  const handleExploreInChart = (card: LeaderboardCardDef) => {
    setScatterPreset(card.targetPreset);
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
          <h1 className="font-editorial text-2xl sm:text-[32px] font-medium tracking-[-0.02em] text-ink leading-[1.15]">
            Europe&apos;s Best Players
          </h1>
          <span
            aria-label="Season 2026/27"
            className="inline-flex items-center h-9 px-3.5 rounded-full bg-surface border border-line text-xs font-medium text-ink-2 tabular-nums shrink-0"
          >
            2026/27
          </span>
        </div>
        <div className="mt-3 max-w-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-medium text-ink-4">Season progress</span>
            <span className="font-mono text-[11px] tabular-nums text-ink-3">
              {metadata.seasonProgress.pct}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Season progress"
            aria-valuenow={metadata.seasonProgress.pct}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full border border-line bg-sunken"
          >
            <div
              className="h-full rounded-full bg-signal"
              style={{ width: `${metadata.seasonProgress.pct}%` }}
            />
          </div>
          <p className="mt-1.5 font-mono text-[11px] tabular-nums text-ink-4">
            {metadata.seasonProgress.matchesPlayed.toLocaleString('en-US')} of{' '}
            {metadata.seasonProgress.matchesScheduled.toLocaleString('en-US')} matches played
          </p>
        </div>
        {subtitleCountLabel && (
          <p className="text-xs text-ink font-mono tabular-nums mt-1">
            {subtitleCountLabel}
          </p>
        )}
      </div>

      {/* Filter Toolbar (Search full width on mobile; League & Club equal width row below) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="relative w-full sm:flex-1 sm:max-w-xs min-w-0">
          <Search
            className="w-4 h-4 text-ink-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.5}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Highlight on chart"
            aria-label="Highlight player or club on chart"
            className="w-full h-11 sm:h-9 pl-9 pr-3 bg-surface border border-line focus:border-signal rounded-lg text-base sm:text-xs text-ink placeholder-ink-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/40 transition-colors duration-150"
          />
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

      {/* Responsive Stack: Chart above Leaderboards on mobile, Leaderboards above Chart on desktop */}
      <div className="flex flex-col gap-6 min-w-0">
        {/* Mobile (< 640px): Segmented control showing one leaderboard card at a time with 48px rows */}
        <div aria-label="Season leaderboards" className="sm:hidden order-2 space-y-3 min-w-0">
          <div
            role="tablist"
            aria-label="Leaderboard category"
            className="grid grid-cols-4 gap-1 p-1 bg-sunken border border-line rounded-xl"
          >
            {(
              [
                { id: 'scorers', label: 'Scorers' },
                { id: 'creators', label: 'Creators' },
                { id: 'defenders', label: 'Defenders' },
                { id: 'goalkeepers', label: 'Keepers' },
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
                  className={`min-h-[44px] px-1.5 text-xs font-medium rounded-lg transition-colors duration-150 whitespace-nowrap truncate focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
                    active
                      ? 'bg-raised text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                      : 'text-ink-3 hover:text-ink'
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
              <article className="bg-surface border border-line rounded-2xl p-4 flex flex-col justify-between">
                <div>
                  <div className="pb-2.5 border-b border-line">
                    <h2 className="font-editorial text-base font-medium text-ink leading-snug">
                      {card.title}
                    </h2>
                    <p
                      className="text-[11px] text-ink-3 mt-0.5"
                      title={card.metricTooltip}
                    >
                      {card.metricLabel}
                    </p>
                  </div>

                  <div className="mt-1 divide-y divide-line-soft">
                    {card.items.length === 0 ? (
                      <div className="py-6 text-center text-xs text-ink-4">
                        No qualifying players
                      </div>
                    ) : (
                      card.items.map((item, index) => (
                        <button
                          key={item.player.id}
                          type="button"
                          onClick={() => onOpenProfile(item.player)}
                          className="w-full min-h-[48px] py-1.5 flex items-center justify-between gap-3 text-left rounded-md hover:bg-raised/80 px-2 -mx-2 transition-colors duration-150 group focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                        >
                          <span className="font-mono text-[11px] text-ink-4 tabular-nums w-5 shrink-0">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-[13px] font-medium text-ink group-hover:text-white leading-tight truncate">
                              {item.player.name}
                            </div>
                            <div className="text-[11px] text-ink-4 mt-0.5 truncate">
                              {formatShortClubName(item.player.squad)}
                            </div>
                          </div>
                          <span
                            className={`font-mono text-[13px] font-medium tabular-nums shrink-0 ${
                              index === 0 ? 'text-signal' : 'text-ink'
                            }`}
                          >
                            {Math.round(item.value).toLocaleString('en-US')}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>

                <div className="pt-2 mt-1.5 border-t border-line-soft">
                  <button
                    type="button"
                    onClick={() => handleExploreInChart(card)}
                    className="inline-flex items-center gap-1 min-h-[44px] px-1 -mx-1 text-xs font-medium text-ink-3 hover:text-signal transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 rounded-sm"
                  >
                    <span>Explore in chart</span>
                    <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                </div>
              </article>
            );
          })()}
        </div>

        {/* Desktop / Tablet (>= 640px): 4 Leaderboard Cards unchanged */}
        <div
          aria-label="Season leaderboards"
          className="hidden sm:grid order-2 md:order-1 sm:grid-cols-2 xl:grid-cols-[1.35fr_1fr_1fr_1fr] gap-3 sm:gap-4"
        >
          {leaderboards.map((card) => (
            <article
              key={card.id}
              className="bg-surface border border-line rounded-2xl p-4 flex flex-col justify-between transition-colors duration-150"
            >
              <div>
                <div className="pb-2.5 border-b border-line">
                  <h2 className="font-editorial text-base font-medium text-ink leading-snug">
                    {card.title}
                  </h2>
                  <p
                    className="text-[11px] text-ink-3 mt-0.5"
                    title={card.metricTooltip}
                  >
                    {card.metricLabel}
                  </p>
                </div>

                <div className="mt-1.5 divide-y divide-line-soft">
                  {card.items.length === 0 ? (
                    <div className="py-6 text-center text-xs text-ink-4">
                      No qualifying players
                    </div>
                  ) : (
                    card.items.map((item, index) => (
                      <button
                        key={item.player.id}
                        type="button"
                        onClick={() => onOpenProfile(item.player)}
                        className="w-full py-2.5 flex items-center justify-between gap-3 text-left rounded-md hover:bg-raised/80 px-1.5 -mx-1.5 transition-colors duration-150 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                      >
                        <span className="font-mono text-[11px] text-ink-4 tabular-nums w-5 shrink-0">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-medium text-ink group-hover:text-white leading-tight">
                            {item.player.name}
                          </div>
                          <div className="text-[11px] text-ink-4 mt-0.5 whitespace-nowrap">
                            {formatShortClubName(item.player.squad)}
                          </div>
                        </div>
                        <span
                          className={`font-mono text-[13px] font-medium tabular-nums shrink-0 ${
                            index === 0 ? 'text-signal' : 'text-ink'
                          }`}
                        >
                          {Math.round(item.value).toLocaleString('en-US')}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>

              <div className="pt-2.5 mt-2 border-t border-line-soft">
                <button
                  type="button"
                  onClick={() => handleExploreInChart(card)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-ink-3 hover:text-signal transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 rounded-sm"
                >
                  <span>Explore in chart</span>
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                </button>
              </div>
            </article>
          ))}
        </div>

        {/* Interactive Scatter Plot */}
        <div ref={chartSectionRef} className="order-1 md:order-2 scroll-mt-20">
          <ScatterPlot
            players={poolPlayers}
            preset={scatterPreset}
            onPresetChange={setScatterPreset}
            searchQuery={search}
            compareTray={compareTray}
            onToggleCompare={onToggleCompare}
            suppressTooltip={isPointerOverTray}
            loading={loading}
          />
        </div>
      </div>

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
            <Scale className="w-4 h-4 text-signal shrink-0 hidden sm:block" strokeWidth={1.5} />

            {compareTray.map((p, idx) => (
              <div
                key={p.id}
                className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 bg-raised border border-line rounded-lg text-xs max-w-[200px]"
              >
                <span className="text-ink font-medium truncate">
                  {p.lastName}
                </span>
                <span className="text-ink-4 text-[11px] shrink-0">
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
              className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-medium bg-signal hover:bg-signal-hover text-signal-ink rounded-lg transition-colors duration-150 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/70"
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
