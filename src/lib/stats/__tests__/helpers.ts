import { emptyStatLine } from '../fotmob';
import type { PlayerCtx, PosGroup, StatLine } from '../types';

let seq = 0;

/** A test player: a league line with sensible defaults, overridable field by field. */
export function makePlayer(
  options: {
    name?: string;
    group?: PosGroup;
    leagueId?: number | null;
    minutes?: number;
    minMinutes?: number;
    poss?: number | null;
    line?: Partial<StatLine>;
  } = {}
): PlayerCtx {
  seq += 1;
  const name = options.name ?? `Player ${seq}`;
  const group = options.group ?? 'W';
  const line: StatLine = {
    ...emptyStatLine(`league:${options.leagueId ?? 47}`),
    minutes: options.minutes ?? 900,
    apps: 10,
    penGoals: 0,
    penAtt: 0,
    ...options.line,
  };
  return {
    id: String(seq),
    name,
    shortName: name.split(' ').slice(-1)[0],
    pos: { primary: group, secondary: null, shares: { [group]: 1 }, label: group, source: 'fotmob' },
    leagueId: options.leagueId === undefined ? 47 : options.leagueId,
    line,
    poss: options.poss === undefined ? 0.5 : options.poss,
    minMinutes: options.minMinutes ?? 405,
  };
}

/** A spread of players whose `field` runs evenly from `from` to `to` (as per-90 at 900 min). */
export function spread(
  count: number,
  group: PosGroup,
  build: (i: number, t: number) => Partial<StatLine>
): PlayerCtx[] {
  return Array.from({ length: count }, (_, i) =>
    makePlayer({ group, line: build(i, count > 1 ? i / (count - 1) : 0) })
  );
}
