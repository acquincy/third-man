import { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Shield, Trophy } from 'lucide-react';
import { formatShortClubName } from '../lib/clubs';
import { flagUrlFor } from '../lib/flags';
import type { Debate } from '../lib/debates';
import { buildStoryRail, inFormBoard } from '../lib/homeFeed';
import { getPlayers, leagueCountryOf } from '../services/playerRepository';
import { ClubBadge } from './ClubBadge';
import type { FilterMetadata, Player } from '../types/player';
import { DebateOfTheWeek } from './DebateOfTheWeek';
import { InFormBoard } from './InFormBoard';
import { ALL_COMPS_BOARDS, ChartTabBar, RaceChart, chartTabsFor, type HomeChartTab } from './RaceCharts';
import { ScatterPlot, type ScatterPresetId } from './ScatterPlot';
import { CompIcon } from './CompIcon';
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

/** The leaderboards open on all competitions; 'other' is what is left outside the league and the Champions League. */
type HomeScope = 'all' | 'league' | 'ucl' | 'other';

const SCOPE_NAME: Record<HomeScope, string> = {
  all: 'All competitions',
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
  const [league, setLeague] = useState<string>('ALL');
  const [squad, setSquad] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [scatterPreset, setScatterPreset] = useState<ScatterPresetId>('xg_xa');
  const [chartTab, setChartTab] = useState<HomeChartTab>('scatter');

  const hasUcl = metadata.leagues.includes(UCL_NAME);
  // All competitions first, then the league, the Champions League and everything else.
  const compOptions = useMemo(
    () => [
      { value: 'all' as const, label: SCOPE_NAME.all, icon: <CompIcon comp="all" /> },
      { value: 'league' as const, label: SCOPE_NAME.league, icon: <CompIcon comp="league" /> },
      ...(hasUcl ? [{ value: 'ucl' as const, label: SCOPE_NAME.ucl, icon: <CompIcon comp="ucl" /> }] : []),
      {
        value: 'other' as const,
        label: SCOPE_NAME.other,
        description: 'Cups, the Europa League and the rest',
        icon: <CompIcon comp="other" />,
      },
    ],
    [hasUcl]
  );

  // The Champions League is its own toggle, so the league list is leagues only.
  const leagueOptions = useMemo<SelectOption<string>[]>(
    () => [
      { value: 'ALL', label: 'Top 5 leagues', icon: <Trophy className="w-5 h-5" strokeWidth={1.75} /> },
      ...metadata.leagues
        .filter((lg) => lg !== UCL_NAME)
        .map((lg) => ({ value: lg, label: lg, icon: <LeagueFlag league={lg} /> })),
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
      { value: 'ALL', label: 'All clubs', icon: <Shield className="w-5 h-5" strokeWidth={1.75} /> },
      ...availableSquads.map((sq) => ({
        value: sq,
        label: formatShortClubName(sq),
        icon: <ClubBadge squad={sq} size={18} />,
      })),
    ],
    [availableSquads]
  );

  useEffect(() => {
    if (squad !== 'ALL' && !availableSquads.includes(squad)) setSquad('ALL');
  }, [squad, availableSquads]);

  // The boards a competition can fill; a board it cannot falls back to the first it can.
  // Other competitions carry goals and assists only, like the general tally.
  const tabs = useMemo(
    () => (scope === 'other' ? chartTabsFor('all').filter((tab) => ALL_COMPS_BOARDS.includes(tab)) : chartTabsFor(scope)),
    [scope]
  );
  const activeTab = tabs.includes(chartTab) ? chartTab : tabs[0];

  // Leaderboard pool: every position in the chosen competition, league and club
  const poolPlayers = useMemo(() => getPlayers({ scope, league, squad }), [scope, league, squad]);
  // All-competitions totals carry goals, assists and ratings only; the other boards and the
  // scatter read League + Champions League combined, which has every stat.
  const detailedPool = useMemo(
    () => (scope === 'all' ? getPlayers({ scope, league, squad, detailed: true }) : poolPlayers),
    [scope, league, squad, poolPlayers]
  );
  const boardPlayers = ALL_COMPS_BOARDS.includes(activeTab) ? poolPlayers : detailedPool;

  // Stories and form read the big five, whatever the leaderboards are filtered to
  const big5 = useMemo(() => getPlayers(), []);
  const stories = useMemo(() => buildStoryRail(big5), [big5]);
  const formBoard = useMemo(() => inFormBoard(big5), [big5]);

  const isNarrowed = scope !== 'all' || league !== 'ALL' || squad !== 'ALL' || search.trim() !== '';
  const resetFilters = () => {
    setScope('all');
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
            <SelectMenu
              ariaLabel="Competition"
              options={compOptions}
              value={scope}
              onChange={setScope}
              className="w-full sm:w-auto min-w-0"
            />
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
                searchPlaceholder="Search clubs"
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
            players={boardPlayers}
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
            players={boardPlayers}
            compareTray={compareTray}
            onOpenProfile={onOpenProfile}
            onToggleCompare={onToggleCompare}
          />
        )}

        {(scope === 'all' || scope === 'other') && (
          <p className="text-xs text-ink-4 leading-relaxed">
            {scope === 'all'
              ? 'Goals + assists and Wonderkids count every competition. The other boards and the scatter add up League and Champions League: FotMob publishes no detailed stats for domestic cups.'
              : 'Other competitions are the domestic cups, the Europa League and the rest, outside the league and the Champions League. Those totals carry goals and assists only.'}
          </p>
        )}
      </section>

    </section>
  );
}

/** A league's country flag, for the league filter; a trophy when the country has no flag. */
function LeagueFlag({ league }: { league: string }) {
  const url = flagUrlFor(leagueCountryOf(league));
  if (!url) return <Trophy className="w-5 h-5" strokeWidth={1.75} />;
  return <img src={url} alt="" loading="lazy" className="w-5 h-[15px] rounded-[3px] object-cover" />;
}
