/**
 * The FotMob watcher's decision, kept apart from scripts/fotmob/watch.mjs so it can be tested
 * without network access (watch-decide.test.mjs).
 *
 *   liveAt  when the data on the live site was built (build.json's generatedAt)
 *   feeds   [{ compId, lastModified }]  FotMob's Last-Modified for each competition's minutes
 *           feed; null when FotMob sent none
 *   runs    recent Build and deploy runs, newest first: [{ id, status, conclusion, createdAt }]
 *
 * A build is started when FotMob changed a feed after the live data was built, unless:
 *   - any run is already queued or running. Only one build runs at a time: a build takes 20 to
 *     40 minutes and FotMob changes every few minutes on match days, so starting one for each
 *     newer change only stacked runs in the Pages queue, where each new one cancelled the last.
 *     The first check after the run ends sees what it missed and starts the next build.
 *   - a run that started after the newest change has finished. A run that failed on that data
 *     is not retried until FotMob changes again, so a broken build cannot start a new run every
 *     15 minutes. Cancelled runs (superseded in the queue) do not count.
 */
export function decide({ liveAt, feeds, runs }) {
  const live = Date.parse(liveAt);
  if (Number.isNaN(live)) throw new Error(`Live build time is not a date: ${liveAt}`);

  const changed = feeds
    .filter((f) => f.lastModified && Date.parse(f.lastModified) > live)
    .sort((a, b) => Date.parse(b.lastModified) - Date.parse(a.lastModified));
  if (!changed.length) return { build: false, reason: 'the live site already has every FotMob update', changed };

  const active = runs.find((r) => r.status !== 'completed');
  if (active) {
    return { build: false, reason: `Build and deploy run ${active.id} is ${active.status.replace('_', ' ')}; the next check after it ends decides again`, changed };
  }

  const newest = Date.parse(changed[0].lastModified);
  const covering = runs.find((r) => r.conclusion !== 'cancelled' && Date.parse(r.createdAt) >= newest);
  if (covering) {
    const state = covering.status === 'completed' ? covering.conclusion : covering.status;
    return {
      build: false,
      reason: `Build and deploy run ${covering.id} (${state}) started after FotMob's newest change`,
      changed,
    };
  }
  return { build: true, reason: `FotMob updated ${changed.length} competition(s) since the live build`, changed };
}
