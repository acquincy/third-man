import { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { BrandMark } from './components/BrandMark';
import { CommandSearchModal } from './components/CommandSearchModal';
import { ExportCardModal } from './components/ExportCardModal';
import { IndexView } from './components/IndexView';
import { ProfileView } from './components/ProfileView';
import { VsView } from './components/VsView';
import type { ExportCardPayload } from './lib/cardRenderer';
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

function parseTabFromLocation(): {
  tab: ActiveTab;
  redirectedFrom: 'dossier' | 'verdict' | null;
} {
  if (typeof window === 'undefined') {
    return { tab: 'index', redirectedFrom: null };
  }
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '');
  const hash = window.location.hash.toLowerCase().replace(/^#\/?/, '');
  const params = new URLSearchParams(window.location.search);
  const queryTab = (params.get('tab') || params.get('view') || '').toLowerCase();

  if (path.endsWith('/verdict') || hash === 'verdict' || queryTab === 'verdict') {
    return { tab: 'vs', redirectedFrom: 'verdict' };
  }
  if (path.endsWith('/dossier') || hash === 'dossier' || queryTab === 'dossier') {
    return { tab: 'profile', redirectedFrom: 'dossier' };
  }
  if (path.endsWith('/vs') || hash === 'vs' || queryTab === 'vs') {
    return { tab: 'vs', redirectedFrom: null };
  }
  if (path.endsWith('/profile') || hash === 'profile' || queryTab === 'profile') {
    return { tab: 'profile', redirectedFrom: null };
  }
  return { tab: 'index', redirectedFrom: null };
}

function redirectLegacyRoute(targetTab: 'profile' | 'vs') {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  url.pathname = TAB_PATH[targetTab];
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

        setSelectedProfilePlayer(defaultA);
        setPlayerA(defaultA);
        setPlayerB(defaultB);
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

  // Keep browser URL & document title synced and redirect legacy /dossier and /verdict routes
  const selectTab = useCallback((tab: ActiveTab) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const targetPath = TAB_PATH[tab];
      if (window.location.pathname !== targetPath || window.location.hash || window.location.search) {
        window.history.pushState(null, '', targetPath);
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
          : 'VS | Third Man';
    } else {
      document.title = 'Third Man — Season Index';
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

  const handleCompareFromProfile = useCallback(
    (player: Player, opponent?: Player) => {
      setPlayerA(player);
      const isGK = player.roleGroup === 'GK';
      if (opponent && (opponent.roleGroup === 'GK') === isGK) {
        setPlayerB(opponent);
      } else {
        const currentIncompatible =
          !playerB || playerB.id === player.id || (playerB.roleGroup === 'GK') !== isGK;
        if (currentIncompatible) {
          const alt =
            allPlayers.find(
              (p) =>
                p.id !== player.id &&
                (isGK ? p.roleGroup === 'GK' : p.roleGroup !== 'GK') &&
                p.roleGroup === player.roleGroup &&
                p.minutes >= 450
            ) ||
            allPlayers.find(
              (p) =>
                p.id !== player.id &&
                (isGK ? p.roleGroup === 'GK' : p.roleGroup !== 'GK') &&
                p.minutes >= 450
            ) ||
            allPlayers.find(
              (p) =>
                p.id !== player.id && (isGK ? p.roleGroup === 'GK' : p.roleGroup !== 'GK')
            );
          if (alt) setPlayerB(alt);
        }
      }
      selectTab('vs');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [playerB, allPlayers, selectTab]
  );

  return (
    <div className="min-h-screen bg-[#111113] text-[#EDEDED] flex flex-col">
      {/* Compact Sticky Editorial Navigation Bar */}
      <header className="sticky top-0 z-30 pt-[env(safe-area-inset-top)] bg-[#111113]/92 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-[1360px] mx-auto h-16 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          {/* Left: Minimal Typographic Wordmark + Pitch Angle Mark (mark only below 640px) */}
          <BrandMark onClick={() => selectTab('index')} />

          {/* Center: Clean View Switcher Tabs */}
          <nav
            aria-label="Primary sections"
            className="flex items-center gap-1 sm:gap-2 h-full min-w-0"
          >
            {(
              [
                { id: 'index', label: 'Index' },
                { id: 'profile', label: 'Profile' },
                { id: 'vs', label: 'VS' },
              ] as const
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={(e) => {
                    if (e.detail > 0) e.currentTarget.blur();
                    selectTab(tab.id);
                  }}
                  className={`relative h-full min-h-[44px] px-3 sm:px-4 inline-flex items-center text-[13px] sm:text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60 rounded-lg ${
                    isActive
                      ? 'text-[#EDEDED]'
                      : 'text-[#9898A0] hover:text-[#EDEDED]'
                  }`}
                >
                  {tab.label}
                  {isActive && (
                    <span
                      className="absolute bottom-0 left-3 right-3 h-[2px] rounded-full bg-[#10B981]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Search Trigger (icon-only below 640px, 44px tap target) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center justify-center gap-2 w-11 h-11 sm:w-auto sm:h-9 sm:px-3.5 bg-[#19191C] hover:bg-[#232327] border border-white/[0.08] hover:border-white/[0.14] rounded-full text-xs font-medium text-[#EDEDED] transition-colors duration-150 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60"
              aria-label="Search players"
            >
              <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#9898A0]" strokeWidth={1.5} />
              <span className="hidden sm:inline">Search</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-[1360px] mx-auto overflow-x-clip pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6 py-5 sm:py-8">
        {loading ? (
          <div className="space-y-4 py-8">
            <div className="h-9 w-52 bg-[#19191C] border border-white/[0.08] rounded-lg" />
            <div className="h-96 w-full bg-[#19191C] border border-white/[0.08] rounded-2xl" />
          </div>
        ) : error || !metadata ? (
          <div className="bg-[#19191C] border border-white/[0.08] rounded-2xl p-8 text-center max-w-lg mx-auto my-12">
            <h2 className="font-editorial text-xl text-[#EDEDED]">Dataset Unavailable</h2>
            <p className="text-xs text-[#9898A0] mt-2">{error || 'Unable to parse season CSV.'}</p>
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
                onOpenSearch={() => setSearchOpen(true)}
                onExportCard={(payload) => setExportPayload(payload)}
              />
            )}

            {activeTab === 'vs' && playerA && playerB && (
              <VsView
                allPlayers={allPlayers}
                playerA={playerA}
                playerB={playerB}
                matchups={matchups}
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
      <footer className="border-t border-white/[0.08] pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6 text-xs text-[#7E7E85]">
        <div className="max-w-[1360px] mx-auto">
          <span>Third Man</span>
        </div>
      </footer>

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
      />
    </div>
  );
}
