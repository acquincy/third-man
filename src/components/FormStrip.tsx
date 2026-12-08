import { useEffect, useMemo, useState } from 'react';
import { computeForm, countsAsMatch, type MatchFilter, type MatchLogEntry } from '../lib/stats';
import { defaultViewOf, getPlayerDetail, seasonStartOf } from '../services/playerRepository';
import type { Player } from '../types/player';

const SHORT_FORM = 5;
const LONG_FORM = 10;

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function resultOf(m: MatchLogEntry): { letter: 'W' | 'D' | 'L'; score: string } {
  const own = m.home ? m.homeScore : m.awayScore;
  const other = m.home ? m.awayScore : m.homeScore;
  return { letter: own > other ? 'W' : own < other ? 'L' : 'D', score: `${own}–${other}` };
}

function ratingClass(rating: number | null): string {
  if (rating === null) return 'text-ink-4';
  if (rating >= 8) return 'text-signal';
  if (rating >= 7) return 'text-ink';
  if (rating >= 6) return 'text-ink-2';
  return 'text-low';
}

interface FormStripProps {
  player: Player;
}

/**
 * Recent matches from FotMob's match log, every competition, most recent first. Club matches
 * only unless internationals are switched on; friendlies and unused-substitute games never count.
 */
export function FormStrip({ player }: FormStripProps) {
  const [log, setLog] = useState<MatchLogEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [withInternationals, setWithInternationals] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLog(null);
    setFailed(false);
    setExpanded(false);
    setWithInternationals(false);
    getPlayerDetail(player.id)
      .then((detail) => {
        if (!cancelled) setLog(detail.matchLog);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [player.id]);

  const seasonStart = seasonStartOf(player);
  const filter: MatchFilter = useMemo(
    () => ({ seasonStart, includeInternational: withInternationals }),
    [seasonStart, withInternationals]
  );

  const matches = useMemo(
    () =>
      (log ?? [])
        .filter((m) => countsAsMatch(m, filter))
        .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
    [log, filter]
  );
  const hasInternationals = useMemo(
    () => (log ?? []).some((m) => m.intl && countsAsMatch(m, { seasonStart, includeInternational: true })),
    [log, seasonStart]
  );

  // The change is measured against the league season's average rating.
  const seasonRating = defaultViewOf(player).line.rating;
  const form = useMemo(
    () => computeForm(log ?? [], SHORT_FORM, filter, seasonRating),
    [log, filter, seasonRating]
  );

  const shown = matches.slice(0, expanded ? LONG_FORM : SHORT_FORM);
  const delta = form.ratingDelta;

  return (
    <section
      aria-label="Form"
      className="bg-surface border border-line rounded-2xl py-5 sm:py-6 px-3 sm:px-3.5 min-w-0"
    >
      <div className="px-2 sm:px-2.5 pb-4 border-b border-line flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-title font-medium text-ink">Form</h2>
          <p className="text-xs text-ink-3 mt-1">
            Last {shown.length || SHORT_FORM} {withInternationals ? 'matches' : 'club matches'}, every
            competition
          </p>
        </div>
        {hasInternationals && (
          <button
            type="button"
            aria-pressed={withInternationals}
            onClick={() => setWithInternationals((v) => !v)}
            className={`inline-flex items-center h-11 sm:h-9 px-3 text-xs font-medium rounded-lg border transition-colors duration-150 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
              withInternationals
                ? 'bg-raised border-line-strong text-ink'
                : 'bg-sunken border-line text-ink-3 hover:text-ink'
            }`}
          >
            Internationals {withInternationals ? 'on' : 'off'}
          </button>
        )}
      </div>

      {failed ? (
        <p className="px-2 sm:px-2.5 pt-4 text-xs text-ink-3">The match log could not be loaded.</p>
      ) : log === null ? (
        <div className="px-2 sm:px-2.5 pt-4 space-y-3" role="status" aria-label="Loading form">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-5 bg-raised rounded" />
          ))}
        </div>
      ) : matches.length === 0 ? (
        <p className="px-2 sm:px-2.5 pt-4 text-xs text-ink-3">No matches played yet this season.</p>
      ) : (
        <>
          {/* Last five in one line */}
          <p className="px-2 sm:px-2.5 pt-4 text-body text-ink-2 tabular-nums">
            <span className="text-ink font-medium">Last {form.matches}:</span>{' '}
            {form.goals} {form.goals === 1 ? 'goal' : 'goals'}, {form.assists}{' '}
            {form.assists === 1 ? 'assist' : 'assists'}
            {form.avgRating !== null && `, ${form.avgRating.toFixed(2)} average rating`}
            {delta !== null && Math.abs(delta) >= 0.05 && (
              <span className={delta > 0 ? 'text-signal' : 'text-low'}>
                {' '}
                ({delta > 0 ? '+' : '−'}
                {Math.abs(delta).toFixed(2)} on the league season)
              </span>
            )}
          </p>

          <div className="mt-3" role="table" aria-label="Recent matches">
            <div
              role="row"
              className="grid grid-cols-[40px_minmax(0,1fr)_52px_18px_18px_36px] sm:grid-cols-[52px_minmax(0,1fr)_64px_44px_28px_28px_44px] items-center gap-2 px-2 sm:px-2.5 pb-1.5 text-meta text-ink-4"
            >
              <span role="columnheader">Date</span>
              <span role="columnheader">Opponent</span>
              <span role="columnheader">Result</span>
              <span role="columnheader" className="hidden sm:block text-right">
                Min
              </span>
              <span role="columnheader" className="text-right" title="Goals">
                G
              </span>
              <span role="columnheader" className="text-right" title="Assists">
                A
              </span>
              <span role="columnheader" className="text-right">
                Rating
              </span>
            </div>
            <div className="divide-y divide-line-soft">
              {shown.map((m) => {
                const result = resultOf(m);
                return (
                  <div
                    key={m.matchId}
                    role="row"
                    className="grid grid-cols-[40px_minmax(0,1fr)_52px_18px_18px_36px] sm:grid-cols-[52px_minmax(0,1fr)_64px_44px_28px_28px_44px] items-center gap-2 px-2 sm:px-2.5 py-2 text-body tabular-nums"
                  >
                    <span role="cell" className="text-xs text-ink-3">
                      {DATE_FORMAT.format(new Date(m.date))}
                    </span>
                    <span role="cell" className="min-w-0">
                      <span className="block text-ink truncate">
                        <span className="text-ink-4">{m.home ? 'v ' : '@ '}</span>
                        {m.opponent}
                      </span>
                      <span className="block text-meta text-ink-4 truncate">{m.compName}</span>
                    </span>
                    <span role="cell" className="whitespace-nowrap">
                      <span
                        className={
                          result.letter === 'W'
                            ? 'text-ink font-medium'
                            : result.letter === 'L'
                              ? 'text-ink-4'
                              : 'text-ink-3'
                        }
                      >
                        {result.letter}
                      </span>{' '}
                      <span className="text-ink-3">{result.score}</span>
                    </span>
                    <span role="cell" className="hidden sm:block text-right text-ink-3">
                      {m.minutes}′
                    </span>
                    <span role="cell" className={`text-right ${m.goals > 0 ? 'text-ink font-medium' : 'text-ink-4'}`}>
                      {m.goals}
                    </span>
                    <span role="cell" className={`text-right ${m.assists > 0 ? 'text-ink font-medium' : 'text-ink-4'}`}>
                      {m.assists}
                    </span>
                    <span role="cell" className={`text-right font-medium ${ratingClass(m.rating)}`}>
                      {m.rating !== null ? m.rating.toFixed(1) : '–'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {matches.length > SHORT_FORM && (
            <div className="px-2 sm:px-2.5 pt-3">
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-expanded={expanded}
                className="min-h-[44px] sm:min-h-9 px-3 text-xs font-medium text-ink bg-raised hover:bg-hover border border-line hover:border-line-hover rounded-lg transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
              >
                {expanded ? 'Show last 5' : `Show last ${Math.min(LONG_FORM, matches.length)}`}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
