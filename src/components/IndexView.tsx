import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, RotateCcw } from 'lucide-react';
import { formatShortClubName } from '../lib/clubs';
import type { Debate } from '../lib/debates';
import { buildStoryRail, inFormBoard } from '../lib/homeFeed';
import { getPlayers } from '../services/playerRepository';
import type { FilterMetadata, Player } from '../types/player';
import { DebateOfTheWeek } from './DebateOfTheWeek';
import { InFormBoard } from './InFormBoard';
import { ChartTabBar, RaceChart, chartTabsFor, type HomeChartTab } from './RaceCharts';
import { ScatterPlot, type ScatterPresetId } from './ScatterPlot';
import { Segmented } from './Segmented';
import { SelectMenu, type SelectOption } from './SelectMenu';
import { StoryRail } from './StoryRail';
import { VsPicker } from './VsPicker';

interface IndexViewProps {
  metadata: FilterMetadata;
  compareTray: Player[];
  onOpenProfile: (player: Player) => void;
  onToggleCompare: (player: Player) => void;
  onRemoveFromTray: (playerId: string) => void;
  onLaunchVs: () => void;
  /** The face-off the page leads with; null when the data cannot make one. */
  debate: Debate | null;
  onOpenDebate: (playerA: Player, playerB: Player) => void;
  /** Straight to a head-to-head from a story card. */
  onCompare: (player: Player, opponent?: Player) => void;
}

const UCL_NAME = 'Champions League';

/** The leaderboards open on the general tally (every competition); the rest sit behind a toggle. */
type HomeScope = 'all' | 'league' | 'ucl' | 'other';

const SCOPE_NAME: Record<HomeScope, string> = {
  all: 'General tally',
  league: 'League',
  ucl: 'Champions League',
  other: 'Other competitions',
};

export function IndexView({
  metadata,
  compareTray,
  onOpenProfile,
  onToggleCompare,
  onRemoveFromTray,
  onLaunchVs,
  debate,
  onOpenDebate,
  onCompare,
}: IndexViewProps) {
  const [scope, setScope] = useState<HomeScope>('all');
  const [compsOpen, setCompsOpen] = useState(false);
  const [league, setLeague] = useState<string>('ALL');
  const [squad, setSquad] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [scatterPreset, setScatterPreset] = useState<ScatterPresetId>('xg_xa');
  const [chartTab, setChartTab] = useState<HomeChartTab>('ga');

  const hasUcl = metadata.leagues.includes(UCL_NAME);
  // League first, then the Champions League, then everything else.
  const compOptions = useMemo(
    () => [
      { value: 'league' as const, label: SCOPE_NAME.league },
      ...(hasUcl ? [{ value: 'ucl' as const, label: SCOPE_NAME.ucl }] : []),
      { value: 'other' as const, label: SCOPE_NAME.other },
    ],
    [hasUcl]
  );

  // The Champions League is its own toggle, so the league list is leagues only.
  const leagueOptions = useMemo<SelectOption<string>[]>(
    () => [
      { value: 'ALL', label: 'Top 5 leagues' },
      ...metadata.leagues.filter((lg) => lg !== UCL_NAME).map((lg) => ({ value: lg, label: lg })),
    ],
    [metadata.leagues]
  );

  const availableSquads = useMemo(() => {
    if (scope === 'ucl') return metadata.squadsByLeague[UCL_NAME] ?? [];
    if (league === 'ALL') return metadata.squads;
    return metadata.squadsByLeague[league] ?? [];
  }, [scope, league, metadata]);

  const squadOptions = useMemo<SelectOption<string>[]>(
    () => [
      { value: 'ALL', label: 'All clubs' },
      ...availableSquads.map((sq) => ({ value: sq, label: formatShortClubName(sq) })),
    ],
    [availableSquads]
  );

  useEffect(() => {
    if (squad !== 'ALL' && !availableSquads.includes(squad)) setSquad('ALL');
  }, [squad, availableSquads]);

  // The boards a competition can fill; a board it cannot falls back to the first it can.
  // Other competitions carry goals and assists only, like the general tally.
  const tabs = useMemo(() => chartTabsFor(scope === 'other' ? 'all' : scope), [scope]);
  const activeTab = tabs.includes(chartTab) ? chartTab : tabs[0];

  // Leaderboard pool: every position in the chosen competition, league and club
  const poolPlayers = useMemo(() => getPlayers({ scope, league, squad }), [scope, league, squad]);

  // Stories and form read the big five, whatever the leaderboards are filtered to
  const big5 = useMemo(() => getPlayers(), []);
  const stories = useMemo(() => buildStoryRail(big5), [big5]);
  const formBoard = useMemo(() => inFormBoard(big5), [big5]);

  const isNarrowed = scope !== 'all' || league !== 'ALL' || squad !== 'ALL' || search.trim() !== '';
  const resetFilters = () => {
    setScope('all');
    setCompsOpen(false);
    setLeague('ALL');
    setSquad('ALL');
    setSearch('');
  };

  return (
    <section
      aria-label="Europe's Best Players and Leaderboards"
      className="space-y-6 sm:space-y-8 pb-6"
    >
      {/* Header */}
      <div className="pb-4 sm:pb-5 border-b border-line">
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <h1 className="font-editorial text-figure sm:text-name text-ink leading-none">
            Europe&apos;s Best Players
          </h1>
          <span aria-label="Season 2026/27" className="text-body text-ink-3 tabular-nums shrink-0">
            2026/27
          </span>
        </div>
        <div className="mt-3">
          <div className="flex items-center justify-between gap-3">
            <span className="label-quiet text-ink-4">Season progress</span>
            <span className="text-meta tabular-nums text-ink-3">{metadata.seasonProgress.pct}%</span>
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
            <div className="h-full rounded-full bg-ink-3" style={{ width: `${metadata.seasonProgress.pct}%` }} />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-meta tabular-nums text-ink-4">
            <span>Aug &rsquo;26</span>
            <span>May &rsquo;27</span>
          </div>
        </div>
      </div>

      {debate && <DebateOfTheWeek debate={debate} onOpen={onOpenDebate} onOpenProfile={onOpenProfile} />}

      <StoryRail stories={stories} onOpenProfile={onOpenProfile} onCompare={onCompare} />

      <InFormBoard board={formBoard} onOpenProfile={onOpenProfile} />

      {/* Leaderboards: ranked boards first, the scatter kept as an explorer tab */}
      <section aria-label="Leaderboards" className="space-y-4 min-w-0">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
          <h2 className="text-title font-medium text-ink">Leaderboards</h2>
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 min-w-0">
            {/* The general tally, and a toggle that opens the single competitions */}
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <div className="inline-flex items-center gap-1 p-1 bg-sunken border border-line rounded-lg h-11 sm:h-9">
                <button
                  type="button"
                  aria-pressed={scope === 'all'}
                  onClick={() => {
                    setScope('all');
                    setCompsOpen(false);
                  }}
                  className={`shrink-0 px-3 h-9 sm:h-7 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
                    scope === 'all'
                      ? 'bg-raised text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                      : 'text-ink-3 hover:text-ink'
                  }`}
                >
                  {SCOPE_NAME.all}
                </button>
                <button
                  type="button"
                  aria-expanded={compsOpen || scope !== 'all'}
                  aria-controls="leaderboard-competitions"
                  onClick={() => setCompsOpen((open) => !open)}
                  className={`shrink-0 inline-flex items-center gap-1 pl-3 pr-2 h-9 sm:h-7 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
                    scope !== 'all'
                      ? 'bg-raised text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                      : 'text-ink-3 hover:text-ink'
                  }`}
                >
                  {scope === 'all' ? 'Competitions' : SCOPE_NAME[scope]}
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-200 ${compsOpen ? 'rotate-180' : ''}`}
                    strokeWidth={1.75}
                  />
                </button>
              </div>
              {compsOpen && (
                <div id="leaderboard-competitions">
                  <Segmented
                    ariaLabel="Competition"
                    options={compOptions}
                    value={scope === 'all' ? ('' as 'league') : scope}
                    onChange={(value) => setScope(value)}
                  />
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 sm:flex sm:flex-nowrap items-center gap-2 min-w-0">
              {scope !== 'ucl' && (
                <SelectMenu
                  value={league}
                  options={leagueOptions}
                  onChange={setLeague}
                  ariaLabel="Filter by league"
                  className="w-full sm:w-auto min-w-0"
                />
              )}
              <SelectMenu
                value={squad}
                options={squadOptions}
                onChange={setSquad}
                ariaLabel="Filter by club"
                align="end"
                className={`w-full sm:w-auto sm:max-w-[180px] min-w-0 ${scope === 'ucl' ? 'col-span-2' : ''}`}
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
        </div>

        {/* Board tabs, with the head-to-head picker in the top-right corner; both stay in view */}
        <div className="sticky top-[calc(4rem+env(safe-area-inset-top))] z-20 -mx-4 px-4 sm:mx-0 sm:px-0 bg-canvas flex items-end">
          <div className="flex-1 min-w-0">
            <ChartTabBar active={activeTab} tabs={tabs} onChange={setChartTab} />
          </div>
          <div className="shrink-0 pl-3 py-1 border-b border-line">
            <VsPicker picks={compareTray} onRemove={onRemoveFromTray} onLaunch={onLaunchVs} />
          </div>
        </div>

        {activeTab === 'scatter' ? (
          <ScatterPlot
            players={poolPlayers}
            preset={scatterPreset}
            onPresetChange={setScatterPreset}
            searchQuery={search}
            onSearchChange={setSearch}
            compareTray={compareTray}
            onToggleCompare={onToggleCompare}
          />
        ) : (
          <RaceChart
            chart={activeTab}
            players={poolPlayers}
            compareTray={compareTray}
            onOpenProfile={onOpenProfile}
            onToggleCompare={onToggleCompare}
          />
        )}

        {(scope === 'all' || scope === 'other') && (
          <p className="text-xs text-ink-4 leading-relaxed">
            {scope === 'all'
              ? 'The general tally counts every club match: league, cups and Europe. '
              : 'Other competitions are the domestic cups, the Europa League and the rest, outside the league and the Champions League. '}
            Those totals carry goals and assists only, so the expected-goals boards and the scatter sit under
            League and Champions League.
          </p>
        )}
      </section>

    </section>
  );
}
