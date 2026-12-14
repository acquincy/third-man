import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatShortClubName } from '../lib/clubs';
import type { Player } from '../types/player';
import { ClubBadge, CREST } from './ClubBadge';
import { GloveIcon, ShirtIcon, TrophyIcon } from './icons/football';
import { CloseIcon, SearchIcon } from './icons/ui';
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
        className="panel-raised max-sm:rounded-none max-sm:border-0 w-full h-full sm:h-auto sm:max-w-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 flex items-center gap-3 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:pl-5 sm:pr-3 sm:py-3 border-b border-line">
          <SearchIcon size={18} className="text-ink-3 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search players, clubs, or leagues"
            className="w-full min-h-[44px] sm:min-h-10 bg-transparent text-base sm:text-lead text-ink placeholder-ink-4 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-icon"
            aria-label="Close search"
          >
            <CloseIcon />
          </button>
        </div>

        {/* Section header when input is empty */}
        {!isTyping && (
          <div className="shrink-0 pl-5 pr-3 pt-3 pb-1 min-h-11 flex items-center justify-between gap-3">
            <h2 className="section-kicker">{showingRecent ? 'Recent searches' : 'Top players'}</h2>
            {showingRecent && (
              <button type="button" onClick={handleClearRecent} className="btn btn-ghost btn-sm">
                Clear searches
              </button>
            )}
          </div>
        )}

        <div className="flex-1 min-h-0 sm:flex-none sm:max-h-[420px] overflow-y-auto overscroll-contain py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] sm:pb-1.5">
          {isTyping && visiblePlayers.length === 0 ? (
            <div className="px-5 py-10 text-center text-body text-ink-3">
              No players matching “{query}” in the 2026/27 dataset
            </div>
          ) : (
            visiblePlayers.map((player, idx) => {
              const isSelected = idx === activeIndex;
              const PositionIcon = player.roleGroup === 'GK' ? GloveIcon : ShirtIcon;

              return (
                <div
                  key={player.id}
                  onMouseEnter={() => setActiveIndex(idx)}
                  data-active={isSelected ? 'true' : undefined}
                  className="group search-row"
                >
                  <button
                    type="button"
                    onClick={() => handleSelectPlayer(player)}
                    className="search-row-main"
                  >
                    <PlayerAvatar player={player} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-body font-semibold text-ink truncate">
                        {player.name}
                      </span>
                      <span className="search-meta">
                        <span className="search-meta-item">
                          <ClubBadge squad={player.squad} size={CREST.inline} />
                          <span>{formatShortClubName(player.squad)}</span>
                        </span>
                        <span className="search-meta-item">
                          <TrophyIcon size={13} />
                          <span>{player.league}</span>
                        </span>
                        <span className="search-meta-item shrink-0">
                          <PositionIcon size={13} />
                          <span>{player.roleGroup}</span>
                        </span>
                      </span>
                    </span>
                  </button>

                  {showingRecent && (
                    <button
                      type="button"
                      onClick={() => handleRemoveRecent(player.id)}
                      aria-label={`Remove ${player.name} from recent searches`}
                      className="btn btn-ghost btn-icon btn-sm opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100 focus-visible:opacity-100"
                    >
                      <CloseIcon />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Hide keyboard hints on touch devices */}
        <div className="hidden [@media(hover:hover)_and_(pointer:fine)]:flex shrink-0 items-center justify-between pl-5 pr-4 py-2.5 border-t border-line bg-sunken text-meta text-ink-3">
          <span className="inline-flex items-center gap-2">
            <kbd className="kbd">Enter</kbd>
            Open profile
          </span>
          <kbd className="kbd">Esc</kbd>
        </div>
      </div>
    </div>
  );
}
