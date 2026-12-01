import { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { BrandMark } from './components/BrandMark';
import { CommandSearchModal } from './components/CommandSearchModal';
import { DossierView } from './components/DossierView';
import { ExportCardModal } from './components/ExportCardModal';
import { IndexView } from './components/IndexView';
import { VerdictView } from './components/VerdictView';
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

type ActiveTab = 'index' | 'dossier' | 'verdict';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('index');
  const [minMinutes] = useState<number>(0);

  const [allPlayers, setAllPlayers] = useState<Player[]>([]);
  const [metricsById, setMetricsById] = useState<Record<string, MetricDefinition>>({});
  const [metadata, setMetadata] = useState<FilterMetadata | null>(null);
  const [matchups, setMatchups] = useState<CuratedMatchup[]>([]);
  const [hasXG, setHasXG] = useState(false);
  const [hasXA, setHasXA] = useState(false);

  const [selectedDossierPlayer, setSelectedDossierPlayer] = useState<Player | null>(null);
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

        // Default Dossier & Verdict to real marquee players from the attached CSV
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

        setSelectedDossierPlayer(defaultA);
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

  const handleOpenDossier = useCallback((player: Player) => {
    setSelectedDossierPlayer(player);
    setActiveTab('dossier');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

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

  const handleLaunchVerdictFromTray = useCallback(() => {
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
    setActiveTab('verdict');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [compareTray, allPlayers]);

  const handleCompareFromDossier = useCallback(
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
      setActiveTab('verdict');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [playerB, allPlayers]
  );

  const handleSwapPlayers = useCallback(() => {
    setPlayerA((prevA) => {
      setPlayerB(prevA);
      return playerB;
    });
  }, [playerB]);

  return (
    <div className="min-h-screen bg-[#111113] text-[#EDEDED] flex flex-col">
      {/* Compact Sticky Editorial Navigation Bar */}
      <header className="sticky top-0 z-30 h-16 bg-[#111113]/92 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-[1360px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          {/* Left: Minimal Typographic Wordmark + Pitch Angle Mark */}
          <BrandMark onClick={() => setActiveTab('index')} />

          {/* Center: Clean View Switcher Tabs */}
          <nav
            aria-label="Primary sections"
            className="flex items-center gap-1 sm:gap-2 h-full"
          >
            {(
              [
                { id: 'index', label: 'Index' },
                { id: 'dossier', label: 'Dossier' },
                { id: 'verdict', label: 'Verdict' },
              ] as const
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative h-full px-3 sm:px-4 inline-flex items-center text-[13px] sm:text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60 rounded-lg ${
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

          {/* Right: Cmd/Ctrl+K Trigger */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center gap-2 h-9 px-3 bg-[#19191C] hover:bg-[#232327] border border-white/[0.08] hover:border-white/[0.14] rounded-lg text-xs text-[#9898A0] hover:text-[#EDEDED] transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60"
              aria-label="Quick search players (Command K)"
            >
              <Search className="w-4 h-4" strokeWidth={1.5} />
              <span className="hidden lg:inline">Search</span>
              <kbd className="hidden sm:inline font-mono text-[11px] text-[#9898A0] bg-[#111113] border border-white/[0.08] px-1.5 py-0.5 rounded leading-none">
                ⌘K
              </kbd>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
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
                onOpenDossier={handleOpenDossier}
                onToggleCompare={handleToggleCompareTray}
                onRemoveFromTray={handleRemoveFromTray}
                onClearTray={handleClearTray}
                onLaunchVerdict={handleLaunchVerdictFromTray}
              />
            )}

            {activeTab === 'dossier' && selectedDossierPlayer && (
              <DossierView
                player={selectedDossierPlayer}
                minMinutes={minMinutes}
                metricsById={metricsById}
                hasXG={hasXG}
                hasXA={hasXA}
                onBackToIndex={() => setActiveTab('index')}
                onComparePlayer={handleCompareFromDossier}
                onOpenSearch={() => setSearchOpen(true)}
                onExportCard={(payload) => setExportPayload(payload)}
              />
            )}

            {activeTab === 'verdict' && playerA && playerB && (
              <VerdictView
                allPlayers={allPlayers}
                playerA={playerA}
                playerB={playerB}
                matchups={matchups}
                minMinutes={minMinutes}
                metricsById={metricsById}
                onSelectPlayerA={setPlayerA}
                onSelectPlayerB={setPlayerB}
                onSwapPlayers={handleSwapPlayers}
                onOpenDossier={handleOpenDossier}
                onExportCard={(payload) => setExportPayload(payload)}
              />
            )}
          </>
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-white/[0.08] py-4 px-4 sm:px-6 text-xs text-[#7E7E85]">
        <div className="max-w-[1360px] mx-auto">
          <span>Third Man</span>
        </div>
      </footer>

      {/* Modals */}
      <CommandSearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        players={allPlayers}
        onSelectDossier={handleOpenDossier}
      />

      <ExportCardModal
        isOpen={exportPayload !== null}
        onClose={() => setExportPayload(null)}
        payload={exportPayload}
      />
    </div>
  );
}
