import { useEffect, useMemo, useState } from 'react';
import { UCL_ID, countsAsMatch, type CompKey, type MatchLogEntry } from '../lib/stats';
import { getPlayerDetail, otherCompsView, seasonStartOf, viewIn } from '../services/playerRepository';
import { compLogoUrl } from '../lib/compLogos';
import type { Player } from '../types/player';
import { InfoPopover } from './InfoPopover';
import { CheckIcon, ChevronDownIcon, ChevronUpIcon, competitionIcons, statIcons, type IconComponent } from './icons';

interface SeasonTallyProps {
  /** The player's default view. */
  player: Player;
  /** The competition the stats below are showing. */
  comp: CompKey;
  /** Shows a competition's numbers in the rest of the page. */
  onSelectComp: (comp: CompKey) => void;
  /** The card's rarity colour, for the "shown below" marker. */
  accent: string;
}

interface CompRow {
  id: string;
  name: string;
  apps: number;
  goals: number;
  assists: number;
  minutes: number;
  /** The competition's id, for its logo. */
  compId?: number;
  /** Set for a league or the Champions League: the page can show its full stats. */
  comp?: CompKey;
}

const n = (v: number) => v.toLocaleString('en-US');
const SEASON = '2026/27';

/** A league, the Champions League, or a cup (everything from the match log outside those two). */
function iconOf(row: CompRow): IconComponent {
  if (row.comp === 'ucl') return competitionIcons.ucl;
  if (row.comp) return competitionIcons.league;
  return row.id === 'other' ? competitionIcons.all : competitionIcons.cup;
}

/**
 * The season at a glance: games, goals, assists and minutes across every club competition. The
 * Expand button under it opens the same numbers per competition (the league, the Champions League,
 * then the cups and the rest), each with its mark; the columns are icons on a phone and icons with
 * names from 640px. Picking the league or the Champions League switches the stats below.
 */
export function SeasonTally({ player, comp, onSelectComp, accent }: SeasonTallyProps) {
  const [open, setOpen] = useState(false);
  const [log, setLog] = useState<MatchLogEntry[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setOpen(false);
    setLog(null);
    getPlayerDetail(player.id)
      .then((detail) => {
        if (!cancelled) setLog(detail.matchLog);
      })
      .catch(() => {
        if (!cancelled) setLog([]);
      });
    return () => {
      cancelled = true;
    };
  }, [player.id]);

  const total = viewIn(player, 'all')?.line ?? player.line;

  const rows = useMemo(() => {
    const out: CompRow[] = [];
    const fromLine = (key: CompKey): CompRow | null => {
      const view = viewIn(player, key);
      if (!view || view.line.apps <= 0) return null;
      const { apps, goals, assists, minutes } = view.line;
      const compId = key === 'ucl' ? UCL_ID : Number(key.slice('league:'.length));
      return { id: key, name: view.compLabel, compId, apps, goals, assists, minutes, comp: key };
    };
    // Leagues first (the default one leads), then the Champions League.
    const leagueKeys = player.scopes.filter((key) => key.startsWith('league:'));
    for (const key of leagueKeys) {
      const row = fromLine(key);
      if (row) out.push(row);
    }
    if (player.lines.ucl) {
      const row = fromLine('ucl');
      if (row) out.push(row);
    }

    // Everything else from the match log, one row per competition, most games first.
    const known = new Set<number>([UCL_ID, ...leagueKeys.map((key) => Number(key.slice('league:'.length)))]);
    const seasonStart = seasonStartOf(player);
    const others = new Map<string, CompRow>();
    for (const m of log ?? []) {
      if (m.intl || known.has(m.compId) || !countsAsMatch(m, { seasonStart })) continue;
      const row = others.get(m.compName) ?? {
        id: `other:${m.compName}`,
        name: m.compName,
        compId: m.compId,
        apps: 0,
        goals: 0,
        assists: 0,
        minutes: 0,
      };
      row.apps += 1;
      row.goals += m.goals;
      row.assists += m.assists;
      row.minutes += m.minutes;
      others.set(m.compName, row);
    }
    if (others.size > 0) {
      out.push(...[...others.values()].sort((a, b) => b.apps - a.apps || b.minutes - a.minutes));
    } else if (log === null || log.length === 0) {
      // No match log to split them: one row for everything outside the league and Europe.
      const rest = otherCompsView(player);
      if (rest) {
        const { apps, goals, assists, minutes } = rest.line;
        out.push({ id: 'other', name: 'Other competitions', apps, goals, assists, minutes });
      }
    }
    return out;
  }, [player, log]);

  const figures = [
    { label: total.apps === 1 ? 'Game' : 'Games', value: total.apps, Icon: statIcons.games },
    { label: total.goals === 1 ? 'Goal' : 'Goals', value: total.goals, Icon: statIcons.goals },
    { label: total.assists === 1 ? 'Assist' : 'Assists', value: total.assists, Icon: statIcons.assists },
    { label: 'Mins', value: total.minutes, Icon: statIcons.minutes },
  ];
  /** The columns of the breakdown: an icon on a phone, the icon and its name from 640px. */
  const columns = [
    { label: 'Games', Icon: statIcons.games },
    { label: 'Goals', Icon: statIcons.goals },
    { label: 'Assists', Icon: statIcons.assists },
    { label: 'Min', Icon: statIcons.minutes },
  ];

  return (
    <section aria-label={`${SEASON} season`} className="panel season min-w-0 overflow-hidden">
      <div className="season-top">
        <div className="pf-head">
          <h2 className="season-title">
            <span className="season-year">{SEASON}</span>
            <span className="section-kicker">Season</span>
          </h2>
          <InfoPopover title={`${SEASON} season`}>
            <p>Club matches in every competition this season: league, Europe and the cups.</p>
            <p>
              Expand splits the same numbers by competition. Choosing a league or the Champions League shows
              its stats on the rest of the page.
            </p>
          </InfoPopover>
        </div>
        <dl className="season-totals">
          {figures.map(({ label, value, Icon }) => (
            <div key={label} className="season-total">
              <dt>
                <Icon aria-hidden="true" />
                <span>{label}</span>
              </dt>
              <dd className="pf-total">{n(value)}</dd>
            </div>
          ))}
        </dl>
      </div>

      {rows.length > 0 && open && (
        <div id="tally-by-competition" className="season-comps">
          <div aria-hidden="true" className="pf-tally-grid season-cols">
            <span className="section-kicker">Competition</span>
            {columns.map(({ label, Icon }) => (
              <span key={label} className="season-col" title={label}>
                <Icon />
                <span className="hidden sm:inline">{label}</span>
              </span>
            ))}
          </div>
          <ul>
            {rows.map((row) => {
              const shown = row.comp === comp;
              const Icon = iconOf(row);
              const cells = (
                <>
                  <span className="min-w-0 flex items-center gap-2.5">
                    <span className="season-crest" data-shown={shown || undefined} aria-hidden="true">
                      {compLogoUrl(row.compId) ? (
                        <img src={compLogoUrl(row.compId)} alt="" loading="lazy" decoding="async" />
                      ) : (
                        <Icon />
                      )}
                    </span>
                    <span className="truncate text-ink font-semibold">{row.name}</span>
                    {shown && (
                      <span
                        className="chip"
                        style={{
                          color: accent,
                          backgroundColor: `color-mix(in srgb, ${accent} 14%, transparent)`,
                          borderColor: `color-mix(in srgb, ${accent} 40%, transparent)`,
                        }}
                      >
                        <CheckIcon />
                        <span className="sr-only">Stats below</span>
                        <span aria-hidden="true" className="hidden sm:inline">
                          Shown
                        </span>
                      </span>
                    )}
                  </span>
                  <span className="text-right pf-fig">{row.apps}</span>
                  <span className="text-right pf-fig">{row.goals}</span>
                  <span className="text-right pf-fig">{row.assists}</span>
                  <span className="text-right">{n(row.minutes)}</span>
                </>
              );
              const grid = 'pf-tally-grid w-full py-2 text-body text-ink-3 tabular-nums text-left';
              return (
                <li key={row.id}>
                  {row.comp ? (
                    <button
                      type="button"
                      onClick={() => onSelectComp(row.comp!)}
                      aria-pressed={shown}
                      aria-label={`${row.name}: ${row.apps} games, ${row.goals} goals, ${row.assists} assists, ${n(row.minutes)} minutes${shown ? '' : '. Show these stats'}`}
                      title={shown ? undefined : `Show ${row.name} stats`}
                      className={`${grid} pf-row-btn min-h-[48px] sm:min-h-11`}
                    >
                      {cells}
                    </button>
                  ) : (
                    <div className={`${grid} min-h-[48px] sm:min-h-11`}>{cells}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {rows.length > 0 && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="tally-by-competition"
          className="season-expand"
        >
          {open ? 'Collapse' : 'Expand'}
          {open ? <ChevronUpIcon /> : <ChevronDownIcon />}
        </button>
      )}
    </section>
  );
}
