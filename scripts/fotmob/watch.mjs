/**
 * Starts Build and deploy soon after FotMob updates its season stats, instead of waiting for
 * the daily run. Run every 15 minutes by .github/workflows/fotmob-watch.yml.
 *
 *   node scripts/fotmob/watch.mjs             check, and start a build when one is needed
 *   node scripts/fotmob/watch.mjs --dry-run   check and report only (npm run data:watch -- --dry-run)
 *
 * Environment:
 *   GITHUB_TOKEN        token allowed to read and start workflow runs (actions: write)
 *   GITHUB_REPOSITORY   owner/name; set by GitHub Actions
 *   SITE_URL            optional: the live site's base URL; asked of the Pages API when unset
 *   SUPABASE_URL, SUPABASE_ANON_KEY
 *                       optional: report on the Supabase job that starts this workflow every
 *                       15 minutes (pg_cron; see supabase/fotmob-watch-trigger.sql). The call also
 *                       counts as project activity, so a free-plan project is not paused as idle.
 *
 * One check costs one small file from the live site and ten HEAD requests to FotMob:
 *   1. build.json from the live site: when its data was built and FotMob's season id for each
 *      competition (written by scripts/fotmob/build.mjs; index.json is read if it is missing).
 *   2. Last-Modified of each competition's minutes feed. Every match with a player in it
 *      changes that feed, so it moves whenever any of the stats the site uses can.
 *   3. Recent Build and deploy runs, so a build is not started twice for the same change.
 * The rule itself is in watch-decide.mjs.
 */
import { appendFileSync } from 'node:fs';
import { decide } from './watch-decide.mjs';
import { UA, sleep } from './http.mjs';

const SEASON_DIR = '2026-27'; // same as scripts/fotmob/build.mjs and src/services/playerRepository.ts
const BUILD_WORKFLOW = 'build-deploy.yml';
const BUILD_REF = 'main';
const MINUTES_FEED = 'mins_played';

const DRY_RUN = process.argv.includes('--dry-run');
const { GITHUB_TOKEN, GITHUB_REPOSITORY } = process.env;
if (!GITHUB_TOKEN || !GITHUB_REPOSITORY) {
  console.error('Set GITHUB_TOKEN and GITHUB_REPOSITORY (owner/name).');
  process.exit(1);
}

/** fetch with three attempts, backing off 1 s and 3 s. Returns the response, whatever its status. */
async function fetchRetry(url, init = {}) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, init);
      if (res.status < 500) return res;
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
    if (attempt < 2) await sleep(1000 * 3 ** attempt);
  }
  throw new Error(`${url}: ${lastErr.message}`);
}

async function github(path, init = {}) {
  const res = await fetchRetry(`https://api.github.com/repos/${GITHUB_REPOSITORY}${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...init.headers,
    },
  });
  if (!res.ok) throw new Error(`GitHub ${init.method ?? 'GET'} ${path}: HTTP ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

/** The live data's build time and season ids. The query string skips the Pages CDN cache. */
async function liveBuild(siteUrl) {
  for (const file of ['build.json', 'index.json']) {
    const res = await fetchRetry(`${siteUrl}data/${SEASON_DIR}/${file}?t=${Date.now()}`);
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`${file} on the live site: HTTP ${res.status}`);
    const { generatedAt, comps } = await res.json();
    return { generatedAt, comps: Object.values(comps).map((c) => ({ id: c.id, name: c.name, seasonId: c.seasonId })) };
  }
  throw new Error(`Neither build.json nor index.json is on the live site under ${siteUrl}data/${SEASON_DIR}/`);
}

async function feedStamp(comp) {
  const url = `https://data.fotmob.com/stats/${comp.id}/season/${comp.seasonId}/${MINUTES_FEED}.json`;
  const res = await fetchRetry(url, { method: 'HEAD', headers: { 'User-Agent': UA } });
  return { compId: comp.id, name: comp.name, lastModified: res.ok ? res.headers.get('last-modified') : null };
}

/**
 * The Supabase trigger's health, as a line for the log. Never fails the run: the GitHub schedule
 * and the daily build still work without Supabase.
 */
async function supabaseTrigger() {
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return { line: 'Supabase trigger: not checked (no SUPABASE_URL / SUPABASE_ANON_KEY)' };
  try {
    const res = await fetchRetry(`${SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/fotmob_watch_status`, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (!res.ok) return { warn: `Supabase trigger: status check failed, HTTP ${res.status}` };
    const s = await res.json();
    if (!s.token_configured) return { warn: 'Supabase trigger: Vault secret github_actions_token is missing, so Supabase is not starting this workflow' };
    const ageMin = s.last_requested_at ? Math.round((Date.now() - Date.parse(s.last_requested_at)) / 60000) : null;
    const line = `Supabase trigger: last start ${ageMin ?? '?'} min ago (GitHub answered ${s.last_status ?? 'nothing yet'}), ${s.requests_last_hour} in the last hour`;
    if (ageMin === null || ageMin > 45) return { warn: `${line}; it should start every 15 minutes` };
    if (s.last_status && s.last_status !== '204' && s.last_status !== 'pending') return { warn: `${line}; GitHub should answer 204 (check the token)` };
    return { line };
  } catch (err) {
    return { warn: `Supabase trigger: status check failed, ${err.message}` };
  }
}

const siteUrl = (process.env.SITE_URL || (await github('/pages')).html_url).replace(/\/?$/, '/');
const live = await liveBuild(siteUrl);
const feeds = await Promise.all(live.comps.map(feedStamp));
const { workflow_runs } = await github(`/actions/workflows/${BUILD_WORKFLOW}/runs?per_page=20`);
const runs = workflow_runs.map((r) => ({ id: r.id, status: r.status, conclusion: r.conclusion, createdAt: r.created_at }));

const result = decide({ liveAt: live.generatedAt, feeds, runs });
const trigger = await supabaseTrigger();
// ::warning:: shows on the run's summary page in GitHub Actions.
if (trigger.warn) console.log(`${process.env.GITHUB_ACTIONS ? '::warning::' : 'Warning: '}${trigger.warn}`);

const lines = [
  trigger.line ?? trigger.warn,
  `Live data built ${live.generatedAt}`,
  ...feeds.map((f) => `  ${(f.name ?? String(f.compId)).padEnd(18)} ${f.lastModified ? new Date(f.lastModified).toISOString() : 'no Last-Modified'}${result.changed.includes(f) ? '  changed' : ''}`),
  `${result.build ? (DRY_RUN ? 'Would start' : 'Starting') + ' Build and deploy' : 'No build'}: ${result.reason}.`,
];
console.log(lines.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, '```\n' + lines.join('\n') + '\n```\n');

const missing = feeds.filter((f) => !f.lastModified);
if (missing.length === feeds.length) {
  console.error('FotMob sent no Last-Modified for any feed; the watcher cannot tell when it updates.');
  process.exit(1);
}
if (missing.length) console.warn(`No Last-Modified for: ${missing.map((f) => f.name ?? f.compId).join(', ')}`);

if (result.build && !DRY_RUN) {
  await github(`/actions/workflows/${BUILD_WORKFLOW}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: BUILD_REF }) });
  console.log(`Started ${BUILD_WORKFLOW} on ${BUILD_REF}.`);
}
