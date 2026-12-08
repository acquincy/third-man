import type { CompKey } from './stats';
import type { Player } from '../types/player';
import { withBase } from './base';

/**
 * Shareable addresses: /profile/<player> and /vs/<a>-vs-<b>.
 * A slug is the player's name; the club is appended only when two players share
 * a name (the one with the most minutes keeps the bare name).
 */

function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface PlayerLinkIndex {
  slugOf: (player: Player) => string;
  /** Surname alone when it points at one player ("mbappe"); the full slug otherwise. */
  shortSlugOf: (player: Player) => string;
  bySlug: (slug: string) => Player | null;
}

export function buildPlayerLinkIndex(players: Player[]): PlayerLinkIndex {
  const byId = new Map<string, string>();
  const bySlugMap = new Map<string, Player>();
  const groups = new Map<string, Player[]>();
  for (const p of players) {
    const base = slugify(p.name) || slugify(p.id);
    const list = groups.get(base);
    if (list) list.push(p);
    else groups.set(base, [p]);
  }
  for (const [base, list] of groups) {
    const ordered = [...list].sort((a, b) => b.minutes - a.minutes);
    ordered.forEach((p, i) => {
      let slug = i === 0 ? base : `${base}--${slugify(p.squad)}`;
      if (bySlugMap.has(slug)) slug = `${slug}-${p.id}`;
      byId.set(p.id, slug);
      bySlugMap.set(slug, p);
    });
  }
  // Short links: a surname stands for the player with the most minutes under
  // it, unless it is already somebody's full slug. A surname holding "-vs-"
  // could not be split back out of a matchup address, so it keeps the full slug.
  const shortById = new Map<string, string>();
  const byShortMap = new Map<string, Player>();
  for (const p of [...players].sort((a, b) => b.minutes - a.minutes)) {
    const short = slugify(p.lastName);
    if (!short || short.includes('-vs-') || bySlugMap.has(short) || byShortMap.has(short)) continue;
    byShortMap.set(short, p);
    shortById.set(p.id, short);
  }
  const slugOf = (player: Player) => byId.get(player.id) ?? slugify(player.name);
  return {
    slugOf,
    shortSlugOf: (player) => shortById.get(player.id) ?? slugOf(player),
    bySlug: (slug) => {
      const key = slug.toLowerCase();
      return bySlugMap.get(key) ?? byShortMap.get(key) ?? null;
    },
  };
}

export function profilePath(index: PlayerLinkIndex, player: Player): string {
  return `/profile/${index.slugOf(player)}`;
}

export function vsPath(index: PlayerLinkIndex, a: Player, b: Player | null): string {
  return b ? `/vs/${index.slugOf(a)}-vs-${index.slugOf(b)}` : `/vs/${index.slugOf(a)}`;
}

/** The same pages under their shortest address, for posts: /vs/mbappe-vs-malen. */
export function shortProfilePath(index: PlayerLinkIndex, player: Player): string {
  return `/profile/${index.shortSlugOf(player)}`;
}

export function shortVsPath(index: PlayerLinkIndex, a: Player, b: Player | null): string {
  return b ? `/vs/${index.shortSlugOf(a)}-vs-${index.shortSlugOf(b)}` : `/vs/${index.shortSlugOf(a)}`;
}

/**
 * A competition other than the default one rides in the query: ?scope=ucl, ?scope=all, or
 * ?scope=league-55 for a second league line.
 */
export function scopeQuery(comp: CompKey | null): string {
  return comp ? `?scope=${comp.replace(':', '-')}` : '';
}

export function parseScopeQuery(search: string): CompKey | null {
  const raw = (new URLSearchParams(search).get('scope') ?? '').toLowerCase();
  if (raw === 'ucl' || raw === 'all') return raw;
  const league = /^league-(\d+)$/.exec(raw);
  return league ? `league:${Number(league[1])}` : null;
}

export interface ParsedPlayerPath {
  profile?: Player;
  vsA?: Player;
  vsB?: Player;
}

/** Players named in the current address, if any. */
export function parsePlayerPath(index: PlayerLinkIndex, pathname: string): ParsedPlayerPath {
  const parts = pathname.toLowerCase().split('/').filter(Boolean);
  const rest = parts[1] ? decodeURIComponent(parts[1]) : '';
  if (!rest) return {};
  if (parts[0] === 'profile') {
    const p = index.bySlug(rest);
    return p ? { profile: p } : {};
  }
  if (parts[0] === 'vs') {
    const cut = rest.indexOf('-vs-');
    if (cut === -1) {
      const a = index.bySlug(rest);
      return a ? { vsA: a } : {};
    }
    const a = index.bySlug(rest.slice(0, cut));
    const b = index.bySlug(rest.slice(cut + 4));
    return { vsA: a ?? undefined, vsB: b ?? undefined };
  }
  return {};
}

/** Absolute address for sharing, or the bare path during server rendering. */
export function absoluteUrl(path: string): string {
  return typeof window === 'undefined' ? path : `${window.location.origin}${withBase(path)}`;
}

/** Address as printed on a card: host and path, no scheme. */
export function displayUrl(path: string): string {
  return typeof window === 'undefined' ? path : `${window.location.host}${withBase(path)}`;
}
