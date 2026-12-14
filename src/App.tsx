import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { BottomDockNav } from './components/BottomDockNav';
import { BrandMark } from './components/BrandMark';
import { CommandSearchModal } from './components/CommandSearchModal';
import { ExportCardModal } from './components/ExportCardModal';
import { IndexView } from './components/IndexView';
import { ProfileView } from './components/ProfileView';
import { VsView } from './components/VsView';
import type { ExportCardPayload } from './lib/cardRenderer';
import { currentDebate } from './lib/debates';
import {
  buildPlayerLinkIndex,
  parsePlayerPath,
  parseScopeQuery,
  profilePath,
  scopeQuery,
  vsPath,
  shortProfilePath,
  shortVsPath,
  type PlayerLinkIndex,
} from './lib/playerLinks';
import { appPathname, withBase } from './lib/base';
import type { CompKey } from './lib/stats';
import {
  defaultViewOf,
  getFilterMetadata,
  loadDataset,
  resolveVsScope,
  roleScoreOf,
  scopeKindOf,
  viewIn,
} from './services/playerRepository';
import type { FilterMetadata, Player, ScopeKind } from './types/player';

// The design system page: reached by address only, so it stays out of the main bundle.
const StyleguideView = lazy(() => import('./components/StyleguideView'));

type ActiveTab = 'index' | 'profile' | 'vs' | 'styleguide';

/** VS opens on all competitions (league and Champions League combined) when both players have it. */
const VS_DEFAULT_SCOPE: ScopeKind = 'all';

/** A profile opens in all competitions when the player has numbers there, else their own league. */
function profileDefaultCompOf(player: Player): CompKey {
  return viewIn(player, 'all') ? 'all' : player.comp;
}

const TAB_PATH: Record<ActiveTab, string> = {
  index: '/',
  profile: '/profile',
  vs: '/vs',
  styleguide: '/styleguide',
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
  if (head === 'styleguide') {
    return { tab: 'styleguide', redirectedFrom: null };
  }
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
  const [allPlayers, setAllPlayers] = useState<Player[]>([]);
  const [metadata, setMetadata] = useState<FilterMetadata | null>(null);

  // Players are held as their default views; the competition on screen is tracked beside them.
  const [selectedProfilePlayer, setSelectedProfilePlayer] = useState<Player | null>(null);
  /** The profile's competition; null is the player's default one. */
  const [profileScope, setProfileScope] = useState<CompKey | null>(null);
  const [playerA, setPlayerA] = useState<Player | null>(null);
  const [playerB, setPlayerB] = useState<Player | null>(null);
  const [vsScope, setVsScope] = useState<ScopeKind>(VS_DEFAULT_SCOPE);

  // Up to 2 players staged in the home page's VS picker, in the order they were picked
  const [compareTray, setCompareTray] = useState<Player[]>([]);

  const [searchOpen, setSearchOpen] = useState(false);
  const [exportPayload, setExportPayload] = useState<ExportCardPayload | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Load the player index once; everything else is computed from it in memory
  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const dataset = await loadDataset();
        if (cancelled) return;

        setAllPlayers(dataset.players);
        setMetadata(getFilterMetadata());

        // Profile and VS open on this week's debate
        const firstMatchup = currentDebate(dataset.players, roleScoreOf);
        const defaultA =
          firstMatchup?.playerA ?? dataset.players.find((p) => p.qualified) ?? dataset.players[0] ?? null;
        const defaultB =
          firstMatchup?.playerB ??
          dataset.players.find(
            (p) =>
              p.id !== defaultA?.id &&
              p.qualified &&
              (p.roleGroup === 'GK') === (defaultA?.roleGroup === 'GK')
          ) ??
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

        // A shared link can also name a competition (?scope=ucl).
        const linkedScope = parseScopeQuery(window.location.search);
        if (linkedScope && linked.profile) setProfileScope(linkedScope);
        if (linkedScope && linkedA) setVsScope(scopeKindOf(linkedScope));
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

  // The competition actually shown: the one asked for when the player (or the pair) has it,
  // else all competitions.
  const profileDefaultComp: CompKey | null = selectedProfilePlayer ? profileDefaultCompOf(selectedProfilePlayer) : null;
  const profileComp: CompKey | null =
    selectedProfilePlayer && profileScope && viewIn(selectedProfilePlayer, profileScope)
      ? profileScope
      : profileDefaultComp;
  const vsDefaultScope: ScopeKind =
    playerA && playerB ? resolveVsScope(playerA, playerB, VS_DEFAULT_SCOPE) : VS_DEFAULT_SCOPE;
  const vsShownScope: ScopeKind = playerA && playerB ? resolveVsScope(playerA, playerB, vsScope) : vsScope;
  // A competition other than the default rides in the link; the league one by its id (?scope=league-87).
  const vsScopeQuery =
    playerA && playerB && vsShownScope !== vsDefaultScope
      ? scopeQuery(vsShownScope === 'league' ? playerA.comp : vsShownScope)
      : '';

  const profileLink = selectedProfilePlayer
    ? profilePath(linkIndex, selectedProfilePlayer) +
      scopeQuery(profileComp !== profileDefaultComp ? profileComp : null)
    : '/profile';
  const vsLink = playerA
    ? vsPath(linkIndex, playerA, playerB) + vsScopeQuery
    : '/vs';

  // The address always names the player or matchup on screen, so it can be shared as is.
  useEffect(() => {
    if (loading || typeof window === 'undefined') return;
    const target = activeTab === 'profile' ? profileLink : activeTab === 'vs' ? vsLink : null;
    if (target && appPathname() + window.location.search !== target) {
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
      if (!onTab || window.location.hash) {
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
    } else if (activeTab === 'styleguide') {
      document.title = 'Styleguide | Third Man';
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
      const linkedScope = parseScopeQuery(window.location.search);
      if (linked.profile) {
        setSelectedProfilePlayer(linked.profile);
        setProfileScope(linkedScope);
      }
      if (linked.vsA) {
        setPlayerA(linked.vsA);
        setPlayerB(linked.vsB ?? null);
        setVsScope(linkedScope ? scopeKindOf(linkedScope) : VS_DEFAULT_SCOPE);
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
      // A view from a competition list (say the Champions League leaders) opens in that competition.
      // A default view (search, rails) carries no choice, so it opens where every profile opens;
      // League + Champions League combined opens as all competitions.
      const base = defaultViewOf(player);
      const asked: CompKey | null =
        player.comp === base.comp ? null : player.comp === 'combined' ? 'all' : player.comp;
      setSelectedProfilePlayer(base);
      setProfileScope(asked === null || asked === profileDefaultCompOf(base) ? null : asked);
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

  const handleLaunchVsFromTray = useCallback(() => {
    if (compareTray.length < 2) return;
    // The picker shows the first pick right of the VS and the second left, and the VS page keeps
    // those sides: the second pick is player A (left), the first is player B (right).
    const first = defaultViewOf(compareTray[1]);
    const second = defaultViewOf(compareTray[0]);
    // Two picks from the Champions League list are compared there.
    setVsScope(compareTray.every((p) => p.comp === 'ucl') ? 'ucl' : VS_DEFAULT_SCOPE);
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
            p.qualified
        ) ||
        allPlayers.find(
          (p) => p.id !== first.id && (firstIsGK ? p.roleGroup === 'GK' : p.roleGroup !== 'GK')
        );
      setPlayerB(compatible ?? second);
    }
    selectTab('vs');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [compareTray, allPlayers, selectTab]);

  // The face-off the home page leads with: editorial, or worked out from the data.
  const debate = useMemo(
    () => (allPlayers.length > 0 ? currentDebate(allPlayers, roleScoreOf) : null),
    [allPlayers]
  );
  const handleOpenDebate = useCallback(
    (a: Player, b: Player) => {
      setPlayerA(defaultViewOf(a));
      setPlayerB(defaultViewOf(b));
      // Open in the competition the home page scored it in.
      setVsScope(scopeKindOf(a.comp));
      selectTab('vs');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [selectTab]
  );

  const handleCompareFromProfile = useCallback(
    (player: Player, opponent?: Player) => {
      setPlayerA(defaultViewOf(player));
      // No opponent means the user wants to pick one inside VS; leave slot B open.
      setPlayerB(opponent ? defaultViewOf(opponent) : null);
      // Stay in the competition the profile was showing; its default one opens the VS default.
      setVsScope(player.comp === defaultViewOf(player).comp ? VS_DEFAULT_SCOPE : scopeKindOf(player.comp));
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
            <p className="text-xs text-ink-3 mt-2">{error || 'Unable to load the season data.'}</p>
          </div>
        ) : (
          <>
            {activeTab === 'index' && (
              <IndexView
                metadata={metadata}
                compareTray={compareTray}
                onOpenProfile={handleOpenProfile}
                onToggleCompare={handleToggleCompareTray}
                onRemoveFromTray={handleRemoveFromTray}
                onLaunchVs={handleLaunchVsFromTray}
                debate={debate}
                onOpenDebate={handleOpenDebate}
                onCompare={handleCompareFromProfile}
              />
            )}

            {activeTab === 'profile' && selectedProfilePlayer && (
              <ProfileView
                player={selectedProfilePlayer}
                comp={profileComp ?? selectedProfilePlayer.comp}
                onSelectComp={(comp) =>
                  setProfileScope(comp === profileDefaultComp ? null : comp)
                }
                onOpenProfile={handleOpenProfile}
                onComparePlayer={handleCompareFromProfile}
                onExportCard={(payload) => setExportPayload(payload)}
              />
            )}

            {activeTab === 'styleguide' && (
              <Suspense fallback={<div className="h-9 w-52 bg-surface rounded-lg" role="status" aria-label="Loading styleguide" />}>
                <StyleguideView players={allPlayers} />
              </Suspense>
            )}

            {activeTab === 'vs' && playerA && (
              <VsView
                allPlayers={allPlayers}
                playerA={playerA}
                playerB={playerB}
                scope={vsShownScope}
                onSelectScope={setVsScope}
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
            Stats and player photos: FotMob (data by Opta). Club names, crests and kit colours are
            trademarks of their respective owners. Third Man is not affiliated with or endorsed by
            any club, league or data provider.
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
        activeTab={activeTab === 'styleguide' ? null : activeTab}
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
            ? shortProfilePath(linkIndex, exportPayload.profile.player) +
              scopeQuery(profileComp !== profileDefaultComp ? profileComp : null)
            : exportPayload?.kind === 'vs'
              ? shortVsPath(linkIndex, exportPayload.playerA, exportPayload.playerB) + vsScopeQuery
              : '/'
        }
      />
    </div>
  );
}
