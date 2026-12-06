import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { BottomDockNav } from './components/BottomDockNav';
import { BrandMark } from './components/BrandMark';
import { CommandSearchModal } from './components/CommandSearchModal';
import { ExportCardModal } from './components/ExportCardModal';
import { IndexView } from './components/IndexView';
import { ProfileView } from './components/ProfileView';
import { VsView } from './components/VsView';
import type { ExportCardPayload } from './lib/cardRenderer';
import { buildSuggestedMatchups, type SuggestedMatchup } from './lib/homeMatchups';
import {
  buildPlayerLinkIndex,
  parsePlayerPath,
  profilePath,
  vsPath,
  shortProfilePath,
  shortVsPath,
  type PlayerLinkIndex,
} from './lib/playerLinks';
import { appPathname, withBase } from './lib/base';
import {
  getAvailableMetrics,
  getCuratedMatchups,
  getFilterMetadata,
  loadDataset,
} from './services/playerRepository';
import type {
  CuratedMatchup,
  FilterMetadata,
  MetricDefinition,
  Player,
} from './types/player';

type ActiveTab = 'index' | 'profile' | 'vs';

const TAB_PATH: Record<ActiveTab, string> = {
  index: '/',
  profile: '/profile',
  vs: '/vs',
};

const IS_MAC =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform);

function parseTabFromLocation(): {
  tab: ActiveTab;
  redirectedFrom: 'dossier' | 'verdict' | null;
} {
  if (typeof window === 'undefined') {
    return { tab: 'index', redirectedFrom: null };
  }
  const path = appPathname().toLowerCase().replace(/\/+$/, '');
  const hash = window.location.hash.toLowerCase().replace(/^#\/?/, '');
  const params = new URLSearchParams(window.location.search);
  const queryTab = (params.get('tab') || params.get('view') || '').toLowerCase();

  if (path.endsWith('/verdict') || hash === 'verdict' || queryTab === 'verdict') {
    return { tab: 'vs', redirectedFrom: 'verdict' };
  }
  if (path.endsWith('/dossier') || hash === 'dossier' || queryTab === 'dossier') {
    return { tab: 'profile', redirectedFrom: 'dossier' };
  }
  const head = path.split('/').filter(Boolean)[0] ?? '';
  if (head === 'vs' || path.endsWith('/vs') || hash === 'vs' || queryTab === 'vs') {
    return { tab: 'vs', redirectedFrom: null };
  }
  if (head === 'profile' || path.endsWith('/profile') || hash === 'profile' || queryTab === 'profile') {
    return { tab: 'profile', redirectedFrom: null };
  }
  return { tab: 'index', redirectedFrom: null };
}

function redirectLegacyRoute(targetTab: 'profile' | 'vs') {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  url.pathname = withBase(TAB_PATH[targetTab]);
  url.searchParams.delete('tab');
  url.searchParams.delete('view');
  url.hash = '';
  window.history.replaceState(null, '', url.pathname + url.search);
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    const initial = parseTabFromLocation();
    if (initial.redirectedFrom === 'verdict') {
      redirectLegacyRoute('vs');
    } else if (initial.redirectedFrom === 'dossier') {
      redirectLegacyRoute('profile');
    }
    return initial.tab;
  });
  const [minMinutes] = useState<number>(0);

  const [allPlayers, setAllPlayers] = useState<Player[]>([]);
  const [metricsById, setMetricsById] = useState<Record<string, MetricDefinition>>({});
  const [metadata, setMetadata] = useState<FilterMetadata | null>(null);
  const [matchups, setMatchups] = useState<CuratedMatchup[]>([]);
  const [hasXG, setHasXG] = useState(false);
  const [hasXA, setHasXA] = useState(false);

  const [selectedProfilePlayer, setSelectedProfilePlayer] = useState<Player | null>(null);
  const [playerA, setPlayerA] = useState<Player | null>(null);
  const [playerB, setPlayerB] = useState<Player | null>(null);

  // Max 2 players staged in the Index bottom Compare tray
  const [compareTray, setCompareTray] = useState<Player[]>([]);

  const [searchOpen, setSearchOpen] = useState(false);
  const [exportPayload, setExportPayload] = useState<ExportCardPayload | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Bootstrap real CSV dataset via repository
  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const [dataset, metricInfo, filterMeta, presetMatchups] = await Promise.all([
          loadDataset(),
          getAvailableMetrics(),
          getFilterMetadata(),
          getCuratedMatchups(),
        ]);

        if (cancelled) return;

        setAllPlayers(dataset.players);
        setMetricsById(metricInfo.metricsById);
        setHasXG(metricInfo.hasXG);
        setHasXA(metricInfo.hasXA);
        setMetadata(filterMeta);
        setMatchups(presetMatchups);

        // Default Profile & VS to real marquee players from the attached CSV
        const firstMatchup = presetMatchups[0];
        const defaultA =
          (firstMatchup && dataset.players.find((p) => p.id === firstMatchup.playerAId)) ||
          dataset.players.find((p) => p.minutes >= 450) ||
          dataset.players[0] ||
          null;
        const defaultB =
          (firstMatchup && dataset.players.find((p) => p.id === firstMatchup.playerBId)) ||
          dataset.players.find((p) => p.id !== defaultA?.id && p.minutes >= 450) ||
          dataset.players[1] ||
          null;

        // A shared link names its players; they win over the defaults.
        const index = buildPlayerLinkIndex(dataset.players);
        const linked = parsePlayerPath(index, appPathname());
        const linkedA = linked.vsA ?? null;
        const linkedB =
          linked.vsB && linkedA && (linked.vsB.roleGroup === 'GK') === (linkedA.roleGroup === 'GK')
            ? linked.vsB
            : null;

        setSelectedProfilePlayer(linked.profile ?? defaultA);
        setPlayerA(linkedA ?? defaultA);
        setPlayerB(linkedA ? linkedB : defaultB);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load player statistics dataset.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, []);

  // Global Cmd/Ctrl + K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const linkIndex = useMemo<PlayerLinkIndex>(() => buildPlayerLinkIndex(allPlayers), [allPlayers]);
  const linkIndexRef = useRef(linkIndex);
  linkIndexRef.current = linkIndex;

  const profileLink = selectedProfilePlayer ? profilePath(linkIndex, selectedProfilePlayer) : '/profile';
  const vsLink = playerA ? vsPath(linkIndex, playerA, playerB) : '/vs';

  // The address always names the player or matchup on screen, so it can be shared as is.
  useEffect(() => {
    if (loading || typeof window === 'undefined') return;
    const target = activeTab === 'profile' ? profileLink : activeTab === 'vs' ? vsLink : null;
    if (target && appPathname() !== target) {
      window.history.replaceState(null, '', withBase(target));
    }
  }, [activeTab, profileLink, vsLink, loading]);

  // Keep browser URL & document title synced and redirect legacy /dossier and /verdict routes
  const selectTab = useCallback((tab: ActiveTab) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const targetPath = TAB_PATH[tab];
      const current = appPathname();
      const onTab = tab === 'index' ? current === '/' : current.split('/').filter(Boolean)[0] === tab;
      if (!onTab || window.location.hash || window.location.search) {
        window.history.pushState(null, '', withBase(targetPath));
      }
    }
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (activeTab === 'profile') {
      document.title = selectedProfilePlayer
        ? `${selectedProfilePlayer.name} — Profile | Third Man`
        : 'Profile | Third Man';
    } else if (activeTab === 'vs') {
      document.title =
        playerA && playerB
          ? `${playerA.lastName} vs ${playerB.lastName} — VS | Third Man`
          : playerA
            ? `${playerA.lastName} — VS | Third Man`
            : 'VS | Third Man';
    } else {
      document.title = "Third Man — Europe's Best Players, Head to Head";
    }
  }, [activeTab, selectedProfilePlayer, playerA, playerB]);

  useEffect(() => {
    const handleLocationChange = () => {
      const parsed = parseTabFromLocation();
      if (parsed.redirectedFrom === 'verdict') {
        redirectLegacyRoute('vs');
      } else if (parsed.redirectedFrom === 'dossier') {
        redirectLegacyRoute('profile');
      }
      setActiveTab(parsed.tab);
      const linked = parsePlayerPath(linkIndexRef.current, appPathname());
      if (linked.profile) setSelectedProfilePlayer(linked.profile);
      if (linked.vsA) {
        setPlayerA(linked.vsA);
        setPlayerB(linked.vsB ?? null);
      }
    };
    window.addEventListener('hashchange', handleLocationChange);
    window.addEventListener('popstate', handleLocationChange);
    return () => {
      window.removeEventListener('hashchange', handleLocationChange);
      window.removeEventListener('popstate', handleLocationChange);
    };
  }, []);

  const handleOpenProfile = useCallback(
    (player: Player) => {
      setSelectedProfilePlayer(player);
      selectTab('profile');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [selectTab]
  );

  const handleToggleCompareTray = useCallback((player: Player) => {
    setCompareTray((prev) => {
      const exists = prev.some((p) => p.id === player.id);
      if (exists) {
        return prev.filter((p) => p.id !== player.id);
      }
      if (prev.length < 2) {
        return [...prev, player];
      }
      // Replace second slot when 2 are already queued
      return [prev[0], player];
    });
  }, []);

  const handleRemoveFromTray = useCallback((playerId: string) => {
    setCompareTray((prev) => prev.filter((p) => p.id !== playerId));
  }, []);

  const handleClearTray = useCallback(() => {
    setCompareTray([]);
  }, []);

  const handleLaunchVsFromTray = useCallback(() => {
    if (compareTray.length < 2) return;
    const first = compareTray[0];
    const second = compareTray[1];
    const firstIsGK = first.roleGroup === 'GK';
    const secondIsGK = second.roleGroup === 'GK';

    setPlayerA(first);
    if (firstIsGK === secondIsGK) {
      setPlayerB(second);
    } else {
      const compatible =
        allPlayers.find(
          (p) =>
            p.id !== first.id &&
            (firstIsGK ? p.roleGroup === 'GK' : p.roleGroup !== 'GK') &&
            p.minutes >= 450
        ) ||
        allPlayers.find(
          (p) => p.id !== first.id && (firstIsGK ? p.roleGroup === 'GK' : p.roleGroup !== 'GK')
        );
      setPlayerB(compatible ?? second);
    }
    selectTab('vs');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [compareTray, allPlayers, selectTab]);

  const handleOpenMatchup = useCallback(
    (matchup: CuratedMatchup) => {
      const a = allPlayers.find((p) => p.id === matchup.playerAId);
      const b = allPlayers.find((p) => p.id === matchup.playerBId);
      if (!a || !b) return;
      setPlayerA(a);
      setPlayerB(b);
      selectTab('vs');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [allPlayers, selectTab]
  );

  // Home suggestions: the leading pair in each position, from the current data.
  const suggestedMatchups = useMemo(() => buildSuggestedMatchups(allPlayers), [allPlayers]);
  const handleOpenSuggested = useCallback(
    (matchup: SuggestedMatchup) => {
      setPlayerA(matchup.playerA);
      setPlayerB(matchup.playerB);
      selectTab('vs');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [selectTab]
  );

  const handleCompareFromProfile = useCallback(
    (player: Player, opponent?: Player) => {
      setPlayerA(player);
      // No opponent means the user wants to pick one inside VS; leave slot B open.
      setPlayerB(opponent ?? null);
      selectTab('vs');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [selectTab]
  );

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Compact Sticky Editorial Navigation Bar */}
      <header className="sticky top-0 z-30 pt-[env(safe-area-inset-top)] bg-canvas border-b border-line">
        <div className="max-w-[1360px] mx-auto h-16 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6 flex items-center justify-between gap-3">
          {/* Left: Logo + Wordmark lockup */}
          <BrandMark
            onClick={() => selectTab('index')}
            wordmarkClassName="h-[18px] sm:h-[22px] md:h-[24px] w-auto"
          />

          {/* Right: Search Trigger (44px icon on mobile, command field from 640px up) */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="group inline-flex items-center justify-center sm:justify-start gap-2 w-11 h-11 sm:w-[212px] md:w-[264px] sm:h-9 pl-0 sm:pl-3 pr-0 sm:pr-2 bg-surface hover:bg-raised border border-line hover:border-line-strong rounded-lg text-xs font-medium text-ink transition-colors duration-150 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
            aria-label="Search players"
          >
            <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-ink-3" strokeWidth={1.5} />
            <span className="hidden sm:inline flex-1 text-left text-ink-3 group-hover:text-ink-2 transition-colors duration-150">
              Search players
            </span>
            <kbd className="hidden md:inline-flex h-5 items-center rounded border border-line-strong bg-canvas px-1.5 font-mono text-meta leading-none text-ink-4">
              {IS_MAC ? '⌘K' : 'Ctrl K'}
            </kbd>
          </button>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-[1360px] mx-auto overflow-x-clip pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6 py-5 sm:py-8">
        {loading ? (
          <div className="py-8" role="status" aria-label="Loading players">
            <div className="h-9 w-52 bg-surface rounded-lg" />
            <div className="mt-6 bg-surface border border-line rounded-2xl px-4 sm:px-6 py-4">
              <div className="h-5 w-64 max-w-full bg-raised rounded" />
              <ol className="mt-4 space-y-4" aria-hidden="true">
                {[100, 88, 80, 74, 66, 60, 55, 49, 44, 40].map((pct, i) => (
                  <li key={i} className="flex items-center gap-3">
                    <span className="size-8 shrink-0 rounded-full bg-raised" />
                    <span className="hidden sm:block h-3 w-40 shrink-0 bg-raised rounded" />
                    <span className="flex-1">
                      <span
                        className={`block rounded-sm bg-raised ${i === 0 ? 'h-5' : 'h-3.5'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </span>
                    <span className="h-4 w-8 shrink-0 bg-raised rounded" />
                  </li>
                ))}
              </ol>
            </div>
          </div>
        ) : error || !metadata ? (
          <div className="bg-surface border border-line rounded-2xl p-8 text-center max-w-lg mx-auto my-12">
            <h2 className="text-title font-medium text-ink">Dataset unavailable</h2>
            <p className="text-xs text-ink-3 mt-2">{error || 'Unable to parse season CSV.'}</p>
          </div>
        ) : (
          <>
            {activeTab === 'index' && (
              <IndexView
                metricsById={metricsById}
                metadata={metadata}
                compareTray={compareTray}
                onOpenProfile={handleOpenProfile}
                onToggleCompare={handleToggleCompareTray}
                onRemoveFromTray={handleRemoveFromTray}
                onClearTray={handleClearTray}
                onLaunchVs={handleLaunchVsFromTray}
                suggestedMatchups={suggestedMatchups}
                onOpenSuggested={handleOpenSuggested}
              />
            )}

            {activeTab === 'profile' && selectedProfilePlayer && (
              <ProfileView
                player={selectedProfilePlayer}
                minMinutes={minMinutes}
                metricsById={metricsById}
                hasXG={hasXG}
                hasXA={hasXA}
                onOpenProfile={handleOpenProfile}
                onComparePlayer={handleCompareFromProfile}
                onExportCard={(payload) => setExportPayload(payload)}
              />
            )}

            {activeTab === 'vs' && playerA && (
              <VsView
                allPlayers={allPlayers}
                playerA={playerA}
                playerB={playerB}
                minMinutes={minMinutes}
                metricsById={metricsById}
                onSelectPlayerA={setPlayerA}
                onSelectPlayerB={setPlayerB}
                onOpenProfile={handleOpenProfile}
                onExportCard={(payload) => setExportPayload(payload)}
              />
            )}
          </>
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-line pt-4 pb-[calc(5.25rem+max(1rem,env(safe-area-inset-bottom)))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6 text-xs text-ink-4">
        <div className="max-w-[1360px] mx-auto flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-x-8 gap-y-1.5">
          <span className="shrink-0">Third Man · 2026/27 season</span>
          <p className="max-w-[640px] sm:text-right">
            Club names, crests and kit colours are trademarks of their respective owners. Player
            photos are from official club websites. Third Man is not affiliated with or endorsed by
            any club or league.
          </p>
        </div>
      </footer>

      {/* Bottom fade so content passes under the dock instead of colliding with it */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-16 bg-gradient-to-t from-canvas/75 via-canvas/25 to-transparent"
      />

      {/* Centered Floating Pill Navigation */}
      <BottomDockNav
        activeTab={activeTab}
        onSelectTab={(tab) => {
          const changed = activeTab !== tab;
          selectTab(tab);
          if (changed) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }}
      />

      {/* Modals */}
      <CommandSearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        players={allPlayers}
        onSelectProfile={handleOpenProfile}
      />

      <ExportCardModal
        isOpen={exportPayload !== null}
        onClose={() => setExportPayload(null)}
        payload={exportPayload}
        sharePath={
          exportPayload?.kind === 'profile'
            ? shortProfilePath(linkIndex, exportPayload.profile.player)
            : exportPayload?.kind === 'vs'
              ? shortVsPath(linkIndex, exportPayload.playerA, exportPayload.playerB)
              : '/'
        }
      />
    </div>
  );
}
