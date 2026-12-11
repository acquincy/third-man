import type { FormLine, MatchLogEntry } from './types';

/**
 * Form and all-competition totals from a player's FotMob match log (~65 most recent matches,
 * every competition). Friendlies never count; bench appearances never count.
 */

const FRIENDLY = /friendl/i;
/** FotMob only returns this many recent matches; a full log may not reach back to August. */
export const MATCH_LOG_CAP = 65;
const MIN_FORM_MINUTES = 270;

export interface MatchFilter {
  /** ISO date; matches before it belong to another season. */
  seasonStart: string;
  /** When set, only matches for this club count (internationals excluded). */
  clubTeamId?: number | null;
  includeInternational?: boolean;
}

export function countsAsMatch(m: MatchLogEntry, filter: MatchFilter): boolean {
  if (!m.played || m.onBench || m.minutes <= 0) return false;
  if (FRIENDLY.test(m.compName)) return false;
  if (!m.date || m.date < filter.seasonStart) return false;
  // National-team matches only count when asked for.
  if (m.intl && !filter.includeInternational) return false;
  if (filter.clubTeamId != null && !filter.includeInternational && m.teamId !== filter.clubTeamId) {
    return false;
  }
  return true;
}

function sortedMatches(log: MatchLogEntry[], filter: MatchFilter): MatchLogEntry[] {
  return log.filter((m) => countsAsMatch(m, filter)).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

function average(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

/** Last n matches. Fewer are used when fewer have been played. */
export function computeForm(
  log: MatchLogEntry[],
  n: number,
  filter: MatchFilter,
  seasonAvgRating: number | null = null
): FormLine {
  const recent = sortedMatches(log, filter).slice(0, n);
  const minutes = recent.reduce((s, m) => s + m.minutes, 0);
  const goals = recent.reduce((s, m) => s + m.goals, 0);
  const assists = recent.reduce((s, m) => s + m.assists, 0);
  const avgRating = average(recent.map((m) => m.rating).filter((r): r is number => r !== null));
  return {
    n,
    matches: recent.length,
    minutes,
    goals,
    assists,
    gaPer90: minutes >= MIN_FORM_MINUTES ? ((goals + assists) / minutes) * 90 : null,
    avgRating,
    ratingDelta: avgRating !== null && seasonAvgRating !== null ? avgRating - seasonAvgRating : null,
    lastMatchDate: recent[0]?.date ?? null,
  };
}

/** Output over a span of days, for the "last 30 days" form board. */
export interface WindowForm {
  matches: number;
  minutes: number;
  goals: number;
  assists: number;
  avgRating: number | null;
}

const DAY_MS = 86_400_000;

/**
 * Matches in the `days` days before `until` (ISO), skipping the most recent `skipDays` first.
 * With skipDays = days this is the window before the current one, for spotting risers.
 */
export function windowForm(
  log: MatchLogEntry[],
  until: string,
  days: number,
  filter: MatchFilter,
  skipDays = 0
): WindowForm {
  const end = Date.parse(until) - skipDays * DAY_MS;
  const start = end - days * DAY_MS;
  const inWindow = sortedMatches(log, filter).filter((m) => {
    const t = Date.parse(m.date);
    return Number.isFinite(t) && t > start && t <= end;
  });
  return {
    matches: inWindow.length,
    minutes: inWindow.reduce((s, m) => s + m.minutes, 0),
    goals: inWindow.reduce((s, m) => s + m.goals, 0),
    assists: inWindow.reduce((s, m) => s + m.assists, 0),
    avgRating: average(inWindow.map((m) => m.rating).filter((r): r is number => r !== null)),
  };
}

export interface AllCompsLine {
  apps: number;
  minutes: number;
  goals: number;
  assists: number;
  gaPer90: number | null;
  avgRating: number | null;
  potm: number;
  yellow: number;
  red: number;
  /** Matches per competition name, for the "includes" note. */
  byComp: Record<string, number>;
  /** True when the log is capped and may be missing early-season matches. */
  truncated: boolean;
}

/** Season totals across every competition. Basic stats only: FotMob's logs carry no xG. */
export function allCompsLine(log: MatchLogEntry[], filter: MatchFilter): AllCompsLine {
  const matches = sortedMatches(log, filter);
  const minutes = matches.reduce((s, m) => s + m.minutes, 0);
  const goals = matches.reduce((s, m) => s + m.goals, 0);
  const assists = matches.reduce((s, m) => s + m.assists, 0);
  const byComp: Record<string, number> = {};
  for (const m of matches) byComp[m.compName] = (byComp[m.compName] ?? 0) + 1;
  const oldest = log.reduce<string | null>((min, m) => (m.date && (min === null || m.date < min) ? m.date : min), null);
  return {
    apps: matches.length,
    minutes,
    goals,
    assists,
    gaPer90: minutes >= MIN_FORM_MINUTES ? ((goals + assists) / minutes) * 90 : null,
    avgRating: average(matches.map((m) => m.rating).filter((r): r is number => r !== null)),
    potm: matches.filter((m) => m.potm).length,
    yellow: matches.reduce((s, m) => s + m.yellow, 0),
    red: matches.reduce((s, m) => s + m.red, 0),
    byComp,
    truncated: log.length >= MATCH_LOG_CAP && oldest !== null && oldest > filter.seasonStart,
  };
}
