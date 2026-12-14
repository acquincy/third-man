import debatesFile from '../data/debates.json';
import type { Player } from '../types/player';
import { GROUP_NAME } from './metrics';
import type { PosGroup } from './stats';

/**
 * This week's debate: the one face-off the home page leads with. It comes from the editorial
 * list in src/data/debates.json; when nothing there can be shown, it is worked out from the data.
 */

export interface DebateEntry {
  id: string;
  question: string;
  /** FotMob player ids. */
  a: number;
  b: number;
  /** The match the debate belongs to, shown only while its dates are current. */
  fixture?: string;
  /** Inclusive dates (YYYY-MM-DD) the entry leads the page. Entries without dates fill the other weeks. */
  from?: string;
  to?: string;
}

export interface Debate {
  id: string;
  question: string;
  fixture: string | null;
  playerA: Player;
  playerB: Player;
  /** False when the pair was worked out from the numbers, not chosen by an editor. */
  curated: boolean;
}

export const DEBATE_ENTRIES: DebateEntry[] = debatesFile.debates;

/** Whole weeks since a fixed Monday, so the choice changes on Mondays and nowhere else. */
export function weekIndex(now: Date): number {
  const day = Math.floor(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 86_400_000);
  // Day 0 (1 January 1970) was a Thursday.
  return Math.floor((day + 3) / 7);
}

/**
 * The entry for a date: one whose dates include it (the latest to start, if several), else
 * the undated entries in turn, one per week. `usable` drops entries the data cannot show.
 */
export function pickDebateEntry(
  entries: DebateEntry[],
  now: Date,
  usable: (entry: DebateEntry) => boolean = () => true
): DebateEntry | null {
  const today = now.toISOString().slice(0, 10);
  const ok = entries.filter(usable);
  const dated = ok
    .filter((e) => e.from && e.to && e.from <= today && today <= e.to)
    .sort((x, y) => (y.from ?? '').localeCompare(x.from ?? ''));
  if (dated[0]) return dated[0];
  const evergreen = ok.filter((e) => !e.from && !e.to);
  if (evergreen.length === 0) return null;
  return evergreen[weekIndex(now) % evergreen.length];
}

const FALLBACK_GROUPS: PosGroup[] = ['ST', 'W', 'AM', 'CM', 'CB', 'FB', 'GK'];

/**
 * With no editorial entry to show: the two best players in one position on the role score,
 * the position changing each week. Big-5 players over the minutes bar only, so both sit in
 * the same pool.
 */
export function fallbackDebate(
  players: Player[],
  roleScoreOf: (player: Player) => number | null,
  now: Date
): Debate | null {
  const start = weekIndex(now) % FALLBACK_GROUPS.length;
  for (let i = 0; i < FALLBACK_GROUPS.length; i++) {
    const group = FALLBACK_GROUPS[(start + i) % FALLBACK_GROUPS.length];
    const ranked = players
      .filter((p) => p.roleGroup === group && p.leagueTier === 'big5' && p.qualified)
      .map((p) => ({ p, score: roleScoreOf(p) }))
      .filter((r): r is { p: Player; score: number } => r.score !== null)
      .sort((x, y) => y.score - x.score || y.p.minutes - x.p.minutes);
    const [first, second] = ranked;
    if (first && second) {
      return {
        id: `auto:${group}:${first.p.id}:${second.p.id}`,
        question: `Who has been the better ${GROUP_NAME[group].toLowerCase()} this season?`,
        fixture: null,
        playerA: first.p,
        playerB: second.p,
        curated: false,
      };
    }
  }
  return null;
}

/** `players` are default views (one per player). */
export function currentDebate(
  players: Player[],
  roleScoreOf: (player: Player) => number | null,
  now: Date = new Date(),
  entries: DebateEntry[] = DEBATE_ENTRIES
): Debate | null {
  const byId = new Map(players.map((p) => [p.fotmobId, p]));
  const pair = (entry: DebateEntry) => {
    const a = byId.get(entry.a);
    const b = byId.get(entry.b);
    // A goalkeeper can only be measured against a goalkeeper.
    if (!a || !b || a.id === b.id || (a.roleGroup === 'GK') !== (b.roleGroup === 'GK')) return null;
    return { a, b };
  };
  const entry = pickDebateEntry(entries, now, (e) => pair(e) !== null);
  const players2 = entry ? pair(entry) : null;
  if (entry && players2) {
    const dated = Boolean(entry.from && entry.to);
    return {
      id: entry.id,
      question: entry.question,
      fixture: dated ? (entry.fixture ?? null) : null,
      playerA: players2.a,
      playerB: players2.b,
      curated: true,
    };
  }
  return fallbackDebate(players, roleScoreOf, now);
}

/**
 * The questions the home page turns through: the current one first, then the other editorial
 * face-offs the data can show, in the list's order. `players` are default views.
 */
export function debateRotation(
  players: Player[],
  roleScoreOf: (player: Player) => number | null,
  now: Date = new Date(),
  entries: DebateEntry[] = DEBATE_ENTRIES,
  limit = 6
): Debate[] {
  const first = currentDebate(players, roleScoreOf, now, entries);
  if (!first) return [];
  const byId = new Map(players.map((p) => [p.fotmobId, p]));
  const at = entries.findIndex((e) => e.id === first.id);
  const rest: Debate[] = [];
  for (let i = 1; i <= entries.length && rest.length < limit - 1; i++) {
    const entry = entries[(Math.max(at, 0) + i) % entries.length];
    if (entry.id === first.id || rest.some((d) => d.id === entry.id)) continue;
    const a = byId.get(entry.a);
    const b = byId.get(entry.b);
    if (!a || !b || a.id === b.id || (a.roleGroup === 'GK') !== (b.roleGroup === 'GK')) continue;
    rest.push({ id: entry.id, question: entry.question, fixture: null, playerA: a, playerB: b, curated: true });
  }
  return [first, ...rest];
}
