/**
 * Shared fetching helpers for the FotMob scripts: a browser user agent, retries, and a small
 * worker pool. Etiquette: callers use 4 workers with a 120 ms gap after each request.
 */

export const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * GET with four attempts, backing off 1 s, 3 s, 9 s (rides out DNS and CDN blips). `as` is 'json' or 'text'.
 * For JSON, 403/404 return null: a league can lack a feed (e.g. no tracking data) and the CDN
 * answers 403 or 404 for those. With `missingOk`, 404 returns null for text too (a player page
 * that no longer exists).
 */
export async function get(url, as, { missingOk = false } = {}) {
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if ((res.status === 404 || res.status === 403) && as === 'json') return null;
      if (res.status === 404 && missingOk) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return as === 'json' ? await res.json() : await res.text();
    } catch (err) {
      lastErr = err;
      if (attempt < 3) await sleep(1000 * 3 ** attempt);
    }
  }
  throw new Error(`${url}: ${lastErr.message}`);
}

/** Runs fn over items with `size` workers, pausing 120 ms after each item. */
export async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
        await sleep(120);
      }
    })
  );
  return out;
}

/**
 * Reads the season id FotMob's league stats page links to, and checks the page shows the
 * season we expect. The page lists every season feed as data.fotmob.com/stats/{id}/season/{sid}/….
 */
export async function resolveSeason(leagueId, expectedSeason) {
  // Any slug works: FotMob redirects to the canonical one.
  const page = await get(`https://www.fotmob.com/leagues/${leagueId}/stats/x/players`, 'text');
  const seasonLabel = page.match(/"selectedSeason":"([^"]+)"/)?.[1] ?? null;
  const seasonIds = [
    ...new Set(
      [...page.matchAll(new RegExp(`data\\.fotmob\\.com/stats/${leagueId}/season/(\\d+)/`, 'g'))].map((m) => m[1])
    ),
  ];
  const feeds = [
    ...new Set(
      [...page.matchAll(new RegExp(`data\\.fotmob\\.com/stats/${leagueId}/season/\\d+/([A-Za-z0-9_]+)\\.json`, 'g'))].map(
        (m) => m[1]
      )
    ),
  ];
  if (seasonLabel !== expectedSeason) {
    throw new Error(`League ${leagueId}: FotMob is showing season "${seasonLabel}", expected "${expectedSeason}".`);
  }
  if (seasonIds.length !== 1) {
    throw new Error(`League ${leagueId}: could not resolve a single season id (found ${seasonIds.join(', ') || 'none'}).`);
  }
  return { seasonLabel, seasonId: seasonIds[0], feeds };
}
