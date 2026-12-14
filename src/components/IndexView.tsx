import { useEffect, useMemo, useState } from 'react';
import { formatShortClubName } from '../lib/clubs';
import { flagUrlFor } from '../lib/flags';
import type { Debate } from '../lib/debates';
import { buildStoryRail, inFormBoard } from '../lib/homeFeed';
import { getPlayers, leagueCountryOf } from '../services/playerRepository';
import { ClubBadge } from './ClubBadge';
import type { FilterMetadata, Player } from '../types/player';
import { DebateOfTheWeek } from './DebateOfTheWeek';
import { InFormBoard } from './InFormBoard';
import { CalendarIcon, ClubIcon, RankChartIcon, ResetIcon, TrophyIcon } from './icons';
import { InfoPopover } from './InfoPopover';
import {
  ALL_COMPS_BOARDS,
  CHART_PANEL_ID,
  ChartTabBar,
  RaceChart,
  chartTabDomId,
  chartTabsFor,
  type HomeChartTab,
} from './RaceCharts';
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
      { value: 'ALL', label: 'Top 5 leagues', icon: <TrophyIcon /> },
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
      { value: 'ALL', label: 'All clubs', icon: <ClubIcon /> },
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

  const pct = metadata.seasonProgress.pct;

  return (
    <section aria-label="Europe's Best Players and Leaderboards" className="home">
      <header className="home-header">
        <div className="home-title-row">
          <h1 className="home-title">Europe&apos;s Best Players</h1>
          <span aria-label="Season 2026/27" className="chip tabular-nums">
            <CalendarIcon />
            2026/27
          </span>
        </div>
        <div className="home-progress">
          <div className="flex items-center justify-between gap-3">
            <span className="label-quiet text-ink-4">Season progress</span>
            <span className="text-meta tabular-nums text-ink-3">{pct}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="Season progress"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuetext={`${pct}% of the season elapsed, August 2026 to May 2027`}
            className="home-progress-track"
          >
            <div className="home-progress-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </header>

      {debate && (
        <div className="home-debate min-w-0">
          <DebateOfTheWeek debate={debate} onOpen={onOpenDebate} onOpenProfile={onOpenProfile} />
        </div>
      )}

      <div className="home-form min-w-0">
        <InFormBoard board={formBoard} onOpenProfile={onOpenProfile} />
      </div>

      <div className="home-stories min-w-0">
        <StoryRail stories={stories} onOpenProfile={onOpenProfile} onCompare={onCompare} />
      </div>

      {/* Leaderboards: the scatter first, then the ranked boards, one tab each */}
      <section aria-label="Leaderboards" className="home-boards min-w-0">
        <div className="section-head">
          <div className="flex items-center gap-1.5 min-w-0">
            <h2 className="section-title flex items-center gap-2.5">
              <RankChartIcon size={22} className="text-ink-3 shrink-0" />
              Leaderboards
            </h2>
            <InfoPopover title="Leaderboards" align="left">
              <p>
                The ten highest players on each board, for the competition, league and club chosen.
                Each board&apos;s own &ldquo;?&rdquo; says what it counts.
              </p>
              <p>
                Under All competitions, Goals + assists and Wonderkids count every competition. The
                other boards and the scatter add up League and Champions League: FotMob publishes no
                detailed stats for domestic cups.
              </p>
              <p>
                Other competitions are the domestic cups, the Europa League and the rest, outside the
                league and the Champions League. Those totals carry goals and assists only.
              </p>
            </InfoPopover>
          </div>

          <div className="home-filters">
            <SelectMenu
              ariaLabel="Competition"
              options={compOptions}
              value={scope}
              onChange={setScope}
              className="home-filter-wide min-w-0"
            />
            {scope !== 'ucl' && (
              <SelectMenu
                value={league}
                options={leagueOptions}
                onChange={setLeague}
                ariaLabel="Filter by league"
                className="min-w-0"
              />
            )}
            <SelectMenu
              value={squad}
              options={squadOptions}
              onChange={setSquad}
              ariaLabel="Filter by club"
              searchPlaceholder="Search clubs"
              align="end"
              className={`min-w-0 sm:max-w-[180px] ${scope === 'ucl' ? 'home-filter-wide' : ''}`}
            />
            {isNarrowed && (
              <button
                type="button"
                onClick={resetFilters}
                className="btn btn-ghost btn-sm home-filter-wide"
                title="Reset filters"
              >
                <ResetIcon />
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Board tabs, with the head-to-head picker beside them; both stay in view */}
        <div className="home-boards-bar">
          <div className="home-boards-tabs">
            <ChartTabBar active={activeTab} tabs={tabs} onChange={setChartTab} />
          </div>
          <div className="shrink-0">
            <VsPicker picks={compareTray} onRemove={onRemoveFromTray} onLaunch={onLaunchVs} />
          </div>
        </div>

        <div role="tabpanel" id={CHART_PANEL_ID} aria-labelledby={chartTabDomId(activeTab)} className="min-w-0">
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
        </div>
      </section>
    </section>
  );
}

/** A league's country flag, for the league filter; a trophy when the country has no flag. */
function LeagueFlag({ league }: { league: string }) {
  const url = flagUrlFor(leagueCountryOf(league));
  if (!url) return <TrophyIcon />;
  return <img src={url} alt="" loading="lazy" className="w-5 h-[15px] rounded-[3px] object-cover" />;
}
