import { useEffect, useMemo, useState } from 'react';
import { computeForm, countsAsMatch, type MatchFilter, type MatchLogEntry } from '../lib/stats';
import { defaultViewOf, getPlayerDetail, seasonStartOf } from '../services/playerRepository';
import type { Player } from '../types/player';
import { InfoPopover } from './InfoPopover';
import { ChevronDownIcon, ChevronUpIcon, GlobeIcon, TrendDownIcon, TrendUpIcon, statIcons } from './icons';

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

const FormIcon = statIcons.form;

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

  const figures: Array<{ label: string; value: string }> = [
    { label: form.goals === 1 ? 'Goal' : 'Goals', value: String(form.goals) },
    { label: form.assists === 1 ? 'Assist' : 'Assists', value: String(form.assists) },
    { label: 'Rating', value: form.avgRating !== null ? form.avgRating.toFixed(2) : '–' },
  ];
  const TrendIcon = delta !== null && delta < 0 ? TrendDownIcon : TrendUpIcon;

  return (
    <section aria-label="Form" className="panel panel-pad min-w-0">
      <div className="pf-head">
        <h2 className="section-title section-title-sm pf-title">
          <FormIcon />
          <span className="truncate">Form</span>
        </h2>
        <div className="pf-head-tools">
          {hasInternationals && (
            <button
              type="button"
              aria-pressed={withInternationals}
              onClick={() => setWithInternationals((v) => !v)}
              className="btn btn-ghost btn-sm"
            >
              <GlobeIcon />
              Internationals
            </button>
          )}
          <InfoPopover title="How to read form">
            <p>
              The most recent matches from every competition, newest first. Friendlies and games spent on
              the bench are left out; internationals count only when switched on.
            </p>
            <p>
              The figures above the table add up the last {SHORT_FORM} matches. The signed number is the
              average rating over those matches against the player&apos;s league season average.
            </p>
            <p>Ratings are FotMob match ratings, 0 to 10.</p>
          </InfoPopover>
        </div>
      </div>

      {failed ? (
        <p className="pt-4 text-xs text-ink-3">The match log could not be loaded.</p>
      ) : log === null ? (
        <div className="pt-4 space-y-3" role="status" aria-label="Loading form">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-5 bg-raised rounded" />
          ))}
        </div>
      ) : matches.length === 0 ? (
        <p className="pt-4 text-xs text-ink-3">No matches played yet this season.</p>
      ) : (
        <>
          {/* The last five, added up */}
          <dl className="mt-4 flex flex-wrap items-end gap-x-8 gap-y-3 tabular-nums">
            <div className="flex flex-col-reverse">
              <dt className="mt-1 text-meta text-ink-3">{form.matches === 1 ? 'Match' : 'Matches'}</dt>
              <dd className="font-editorial text-figure text-ink-3">{form.matches}</dd>
            </div>
            {figures.map((f) => (
              <div key={f.label} className="flex flex-col-reverse">
                <dt className="mt-1 text-meta text-ink-3">{f.label}</dt>
                <dd className="font-editorial text-figure text-ink">{f.value}</dd>
              </div>
            ))}
            {delta !== null && Math.abs(delta) >= 0.05 && (
              <div className="flex flex-col-reverse">
                <dt className="mt-1 text-meta text-ink-3">vs season</dt>
                <dd className={`flex items-center gap-1.5 font-editorial text-figure ${delta > 0 ? 'text-signal' : 'text-low'}`}>
                  <TrendIcon size={18} />
                  {delta > 0 ? '+' : '−'}
                  {Math.abs(delta).toFixed(2)}
                </dd>
              </div>
            )}
          </dl>

          <div className="mt-4" role="table" aria-label="Recent matches">
            <div
              role="row"
              className="grid grid-cols-[40px_minmax(0,1fr)_52px_18px_18px_36px] sm:grid-cols-[52px_minmax(0,1fr)_64px_44px_28px_28px_44px] items-center gap-2 pb-1.5 text-meta text-ink-4"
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
                    className="grid grid-cols-[40px_minmax(0,1fr)_52px_18px_18px_36px] sm:grid-cols-[52px_minmax(0,1fr)_64px_44px_28px_28px_44px] items-center gap-2 py-2 text-body tabular-nums"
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
            <div className="pt-3">
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-expanded={expanded}
                className="btn btn-secondary btn-sm"
              >
                {expanded ? `Last ${SHORT_FORM}` : `Last ${Math.min(LONG_FORM, matches.length)}`}
                {expanded ? <ChevronUpIcon /> : <ChevronDownIcon />}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
