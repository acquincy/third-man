import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { formatShortClubName } from '../lib/clubs';
import { cardFor } from '../services/playerRepository';
import type { Player } from '../types/player';
import { PlayerAvatar } from './PlayerAvatar';

const RECENT_SEARCHES_KEY = 'thirdman_recent_searches_v1';
const MAX_RECENT_SEARCHES = 8;
const TOP_PLAYERS_LIMIT = 6;

interface CommandSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  players: Player[];
  onSelectProfile: (player: Player) => void;
}

function getGoalsPlusAssists(player: Player): number {
  return player.line.goals + player.line.assists;
}

function readRecentSearchIds(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.length > 0)
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

function writeRecentSearchIds(ids: string[]): void {
  try {
    if (ids.length === 0) {
      window.localStorage.removeItem(RECENT_SEARCHES_KEY);
    } else {
      window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(ids.slice(0, MAX_RECENT_SEARCHES)));
    }
  } catch {
    // Storage unavailable or blocked; keep working in memory
  }
}

export function CommandSearchModal({
  isOpen,
  onClose,
  players,
  onSelectProfile,
}: CommandSearchModalProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentIds, setRecentIds] = useState<string[]>(() => readRecentSearchIds());
  const [mobileViewport, setMobileViewport] = useState<{
    height: number;
    offsetTop: number;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') {
      setMobileViewport(null);
      return;
    }

    const syncViewport = () => {
      if (window.innerWidth >= 640) {
        setMobileViewport(null);
        return;
      }
      const vv = window.visualViewport;
      setMobileViewport({
        height: Math.round(vv ? vv.height : window.innerHeight),
        offsetTop: Math.round(vv ? vv.offsetTop : 0),
      });
    };

    syncViewport();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncViewport);
    vv?.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);

    const prevOverflow = document.body.style.overflow;
    if (window.innerWidth < 640) {
      document.body.style.overflow = 'hidden';
    }

    return () => {
      vv?.removeEventListener('resize', syncViewport);
      vv?.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  const playersById = useMemo(() => {
    const map = new Map<string, Player>();
    for (const player of players) {
      map.set(player.id, player);
    }
    return map;
  }, [players]);

  const recentPlayers = useMemo(() => {
    return recentIds
      .map((id) => playersById.get(id))
      .filter((p): p is Player => Boolean(p))
      .slice(0, MAX_RECENT_SEARCHES);
  }, [recentIds, playersById]);

  const topPlayers = useMemo(() => {
    // Suggestions come from the big five; search reaches every league.
    return players
      .filter((p) => p.leagueTier === 'big5')
      .sort((a, b) => {
        const diff = getGoalsPlusAssists(b) - getGoalsPlusAssists(a);
        if (diff !== 0) return diff;
        return b.minutes - a.minutes;
      })
      .slice(0, TOP_PLAYERS_LIMIT);
  }, [players]);

  const trimmedQuery = query.trim().toLowerCase();
  const isTyping = trimmedQuery.length > 0;

  const filteredResults = useMemo(() => {
    if (!isTyping) return [];
    return players
      .filter((p) => {
        const hay = `${p.name} ${p.squad} ${formatShortClubName(p.squad)} ${p.league} ${p.nationCode} ${p.roleGroup}`.toLowerCase();
        return hay.includes(trimmedQuery);
      })
      .sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(trimmedQuery) ? 1 : 0;
        const bStarts = b.name.toLowerCase().startsWith(trimmedQuery) ? 1 : 0;
        if (aStarts !== bStarts) return bStarts - aStarts;
        return b.minutes - a.minutes;
      })
      .slice(0, 14);
  }, [players, isTyping, trimmedQuery]);

  const showingRecent = !isTyping && recentPlayers.length > 0;
  const visiblePlayers = isTyping
    ? filteredResults
    : showingRecent
      ? recentPlayers
      : topPlayers;

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    setActiveIndex((prev) =>
      visiblePlayers.length === 0 ? 0 : Math.min(prev, visiblePlayers.length - 1)
    );
  }, [visiblePlayers.length]);

  const handleSelectPlayer = useCallback(
    (player: Player) => {
      setRecentIds((prev) => {
        const next = [player.id, ...prev.filter((id) => id !== player.id)].slice(
          0,
          MAX_RECENT_SEARCHES
        );
        writeRecentSearchIds(next);
        return next;
      });
      onSelectProfile(player);
      onClose();
    },
    [onSelectProfile, onClose]
  );

  const handleRemoveRecent = useCallback((playerId: string) => {
    setRecentIds((prev) => {
      const next = prev.filter((id) => id !== playerId);
      writeRecentSearchIds(next);
      return next;
    });
  }, []);

  const handleClearRecent = useCallback(() => {
    setRecentIds([]);
    writeRecentSearchIds([]);
    setActiveIndex(0);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) =>
          visiblePlayers.length === 0 ? 0 : Math.min(visiblePlayers.length - 1, prev + 1)
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key === 'Enter' && visiblePlayers[activeIndex]) {
        e.preventDefault();
        handleSelectPlayer(visiblePlayers[activeIndex]);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, visiblePlayers, activeIndex, onClose, handleSelectPlayer]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-x-0 top-0 sm:inset-0 z-50 flex items-stretch sm:items-start justify-center p-0 sm:pt-[10vh] sm:px-4 bg-scrim/70"
      style={
        mobileViewport
          ? { height: `${mobileViewport.height}px`, top: `${mobileViewport.offsetTop}px` }
          : undefined
      }
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick player search"
    >
      <div
        className="w-full h-full sm:h-auto sm:max-w-2xl bg-surface border-0 sm:border sm:border-line rounded-none sm:rounded-[16px] shadow-[0_16px_48px_rgba(0,0,0,0.55)] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 flex items-center gap-3 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:px-4 sm:py-3.5 border-b border-line">
          <Search className="w-4 h-4 text-ink-4 shrink-0" strokeWidth={1.5} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search players, clubs, or leagues"
            className="w-full min-h-[44px] sm:min-h-0 bg-transparent text-base sm:text-sm text-ink placeholder-ink-4 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 sm:w-auto sm:h-auto inline-flex items-center justify-center p-2 sm:p-1.5 text-ink-3 hover:text-ink rounded-lg transition-colors duration-150 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
            aria-label="Close search"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Section header when input is empty */}
        {!isTyping && (
          <div className="shrink-0 px-4 pt-3 pb-2 border-b border-line-soft flex items-center justify-between gap-3">
            <div>
              <h2 className="text-meta font-medium text-ink-3">
                {showingRecent ? 'Recent searches' : 'Top players'}
              </h2>
            </div>
            {showingRecent && (
              <button
                type="button"
                onClick={handleClearRecent}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center text-xs font-medium text-ink-3 hover:text-ink transition-colors duration-150 py-0.5 px-2 -mr-2 sm:mr-0 sm:px-1 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 shrink-0"
              >
                Clear searches
              </button>
            )}
          </div>
        )}

        <div className="flex-1 min-h-0 sm:flex-none sm:max-h-[420px] overflow-y-auto overscroll-contain divide-y divide-line-soft pb-[env(safe-area-inset-bottom)] sm:pb-0">
          {isTyping && visiblePlayers.length === 0 ? (
            <div className="px-5 py-10 text-center text-body text-ink-3">
              No players matching “{query}” in the 2026/27 dataset
            </div>
          ) : (
            visiblePlayers.map((player, idx) => {
              const isSelected = idx === activeIndex;

              return (
                <div
                  key={player.id}
                  onMouseEnter={() => setActiveIndex(idx)}
                  className={`group flex items-center gap-2 px-4 min-h-[56px] sm:min-h-0 transition-colors duration-150 ${
                    isSelected ? 'bg-raised' : 'bg-transparent'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectPlayer(player)}
                    className="flex-1 min-w-0 min-h-[56px] sm:min-h-0 py-3 flex items-center gap-3 text-left focus:outline-none"
                  >
                    <PlayerAvatar player={player} size={36} />
                    <span className="min-w-0 flex-1">
                    <span className="block text-body font-medium text-ink truncate">
                      {player.name}
                    </span>
                    <span className="block text-xs text-ink-3 truncate mt-0.5">
                      {formatShortClubName(player.squad)} · {player.league} · {player.roleGroup}
                    </span>
                    </span>
                    <OvrChip player={player} />
                  </button>

                  {showingRecent && (
                    <button
                      type="button"
                      onClick={() => handleRemoveRecent(player.id)}
                      aria-label={`Remove ${player.name} from recent searches`}
                      className="w-11 h-11 sm:w-auto sm:h-auto inline-flex items-center justify-center p-2 sm:p-1.5 -mr-2 sm:-mr-1 text-ink-4 hover:text-ink rounded-lg transition-opacity transition-colors duration-150 opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100 focus-visible:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 shrink-0"
                    >
                      <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" strokeWidth={1.75} />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Hide keyboard hints on touch devices */}
        <div className="hidden [@media(hover:hover)_and_(pointer:fine)]:flex shrink-0 items-center justify-between px-4 py-3 border-t border-line bg-sunken text-xs text-ink-4">
          <span>Enter to open profile</span>
          <kbd className="font-mono text-meta bg-surface border border-line px-1.5 py-0.5 rounded text-ink-3">
            Esc
          </kbd>
        </div>
      </div>
    </div>
  );
}

const RARITY_CHIP: Record<string, string> = {
  base: 'text-rarity-base border-rarity-base/50',
  rare: 'text-rarity-rare border-rarity-rare/50',
  elite: 'text-rarity-elite border-rarity-elite/50',
  icon: 'text-rarity-icon border-rarity-icon/50',
};

/** The card's overall in its finish's colour; dimmed for an early read, nothing when unranked. */
function OvrChip({ player }: { player: Player }) {
  const card = cardFor(player);
  if (card.roleScore === null) return null;
  const early = !player.qualified;
  return (
    <span
      title={early ? 'Overall, early read (under the minutes bar)' : 'Overall (role score)'}
      aria-label={`Overall ${card.roleScore}${early ? ', early read' : ''}`}
      className={`shrink-0 inline-flex items-center justify-center min-w-9 h-6 px-1.5 rounded-md border font-score text-body leading-none tabular-nums ${
        early ? 'text-ink-4 border-line' : RARITY_CHIP[card.rarity]
      }`}
    >
      {card.roleScore}
    </span>
  );
}
