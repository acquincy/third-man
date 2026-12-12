import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, RotateCcw, Scale, Shield, Trophy, X } from 'lucide-react';
import { formatShortClubName } from '../lib/clubs';
import { flagUrlFor } from '../lib/flags';
import type { Debate } from '../lib/debates';
import { buildStoryRail, inFormLeaders } from '../lib/homeFeed';
import { getPlayers, leagueCountryOf } from '../services/playerRepository';
import { ClubBadge } from './ClubBadge';
import type { FilterMetadata, Player, ScopeKind } from '../types/player';
import { DebateOfTheWeek } from './DebateOfTheWeek';
import { InFormBoard } from './InFormBoard';
import { PlayerAvatar } from './PlayerAvatar';
import { ALL_COMPS_BOARDS, ChartTabBar, RaceChart, chartTabsFor, type HomeChartTab } from './RaceCharts';
import { ScatterPlot, type ScatterPresetId } from './ScatterPlot';
import { CompIcon } from './CompIcon';
import { SelectMenu, type SelectOption } from './SelectMenu';
import { StoryRail } from './StoryRail';

interface IndexViewProps {
  metadata: FilterMetadata;
  compareTray: Player[];
  onOpenProfile: (player: Player) => void;
  onToggleCompare: (player: Player) => void;
  onRemoveFromTray: (playerId: string) => void;
  onClearTray: () => void;
  onLaunchVs: () => void;
  /** The face-off the page leads with; null when the data cannot make one. */
  debate: Debate | null;
  onOpenDebate: (playerA: Player, playerB: Player) => void;
  /** Straight to a head-to-head from a story card. */
  onCompare: (player: Player, opponent?: Player) => void;
}

const UCL_NAME = 'Champions League';

export function IndexView({
  metadata,
  compareTray,
  onOpenProfile,
  onToggleCompare,
  onRemoveFromTray,
  onClearTray,
  onLaunchVs,
  debate,
  onOpenDebate,
  onCompare,
}: IndexViewProps) {
  const [scope, setScope] = useState<ScopeKind>('all');
  const [league, setLeague] = useState<string>('ALL');
  const [squad, setSquad] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [scatterPreset, setScatterPreset] = useState<ScatterPresetId>('xg_xa');
  const [chartTab, setChartTab] = useState<HomeChartTab>('scatter');
  const [isPointerOverTray, setIsPointerOverTray] = useState(false);

  const hasUcl = metadata.leagues.includes(UCL_NAME);
  const scopeOptions = useMemo(
    () => [
      { value: 'all' as const, label: 'All competitions', icon: <CompIcon comp="all" /> },
      { value: 'league' as const, label: 'League', icon: <CompIcon comp="league" /> },
      ...(hasUcl ? [{ value: 'ucl' as const, label: 'Champions League', icon: <CompIcon comp="ucl" /> }] : []),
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

  useEffect(() => {
    if (compareTray.length === 0) setIsPointerOverTray(false);
  }, [compareTray.length]);

  // The boards a competition can fill; a board it cannot falls back to the first it can.
  const tabs = useMemo(() => chartTabsFor(scope), [scope]);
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
  const formLeaders = useMemo(() => inFormLeaders(big5), [big5]);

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
      className={`space-y-6 sm:space-y-8 ${compareTray.length > 0 ? 'pb-36 sm:pb-24' : 'pb-6'}`}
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

      <InFormBoard leaders={formLeaders} onOpenProfile={onOpenProfile} />

      {/* Leaderboards: ranked boards first, the scatter kept as an explorer tab */}
      <section aria-label="Leaderboards" className="space-y-4 min-w-0">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
          <h2 className="text-title font-medium text-ink">Leaderboards</h2>
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 min-w-0">
            <SelectMenu
              ariaLabel="Competition"
              options={scopeOptions}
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

        <ChartTabBar active={activeTab} tabs={tabs} onChange={setChartTab} />

        {activeTab === 'scatter' ? (
          <ScatterPlot
            players={boardPlayers}
            preset={scatterPreset}
            onPresetChange={setScatterPreset}
            searchQuery={search}
            onSearchChange={setSearch}
            compareTray={compareTray}
            onToggleCompare={onToggleCompare}
            suppressTooltip={isPointerOverTray}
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

        {scope === 'all' && (
          <p className="text-xs text-ink-4 leading-relaxed">
            Goals + assists and Wonderkids count every competition. The other boards and the scatter add up
            League and Champions League: FotMob publishes no detailed stats for domestic cups.
          </p>
        )}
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
                <span className="text-ink font-medium truncate">{p.lastName}</span>
                <span className="text-ink-4 text-meta shrink-0">{formatShortClubName(p.squad)}</span>
                <button
                  type="button"
                  onClick={() => onRemoveFromTray(p.id)}
                  aria-label={`Remove ${p.name} from comparison`}
                  className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 -my-2 -mr-1 inline-flex items-center justify-center p-1 sm:p-0.5 text-ink-3 hover:text-ink rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.5} />
                </button>
                {idx === 0 && compareTray.length === 2 && <span className="sr-only">versus</span>}
              </div>
            ))}

            {compareTray.length === 1 && (
              <span className="text-xs text-ink-3 truncate">Select 1 more player to compare</span>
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

/** A league's country flag, for the league filter; a trophy when the country has no flag. */
function LeagueFlag({ league }: { league: string }) {
  const url = flagUrlFor(leagueCountryOf(league));
  if (!url) return <Trophy className="w-5 h-5" strokeWidth={1.75} />;
  return <img src={url} alt="" loading="lazy" className="w-5 h-[15px] rounded-[3px] object-cover" />;
}
