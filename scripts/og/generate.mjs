#!/usr/bin/env node
/**
 * Link previews for shared pages.
 *
 * X, WhatsApp, Facebook and the rest read a page's <meta og:image> tags to
 * draw the picture under a pasted link, and their crawlers do not run
 * JavaScript. GitHub Pages is static, so every shareable address needs its own
 * HTML file carrying its own tags and image. This step makes them after
 * `vite build`:
 *
 *   dist/profile/<slug>.html     one per player (short and full address)
 *   dist/vs/<a>-vs-<b>.html      the home page's debates, both ways round
 *   dist/og/...jpg               the card each one points at
 *
 * The cards are the real share cards: the app runs in headless Chromium, each
 * page is opened, Share is pressed, and the rendered card is read back. The
 * browser is told it is on SITE_URL (requests are served from a local Vite
 * server) so the address printed on the card is the live one.
 *
 * Env:
 *   SITE_URL      required, e.g. https://acquincy.github.io/third-man
 *   OG_LIMIT      optional, stop after this many players (for trial runs)
 *   OG_WORKERS    optional, pages rendering at once (default 4)
 *   OG_BUDGET_MINUTES  optional, stop starting new cards after this long
 *                 (default 40). Matchups and the most-played players go first;
 *                 anyone left over shares with the site-wide image instead.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIST = path.join(ROOT, 'dist');
const OG_WIDTH = 1200;
const OG_HEIGHT = 675; // the wide card is 16:9

const siteUrl = (process.env.SITE_URL || '').replace(/\/+$/, '');
if (!/^https?:\/\//.test(siteUrl)) {
  console.error('SITE_URL must be the live address, e.g. https://acquincy.github.io/third-man');
  process.exit(1);
}
const site = new URL(siteUrl);
const basePath = `${site.pathname.replace(/\/+$/, '')}/`; // '/' or '/third-man/'
const limit = Number(process.env.OG_LIMIT) || Infinity;
const workers = Math.max(1, Number(process.env.OG_WORKERS) || 4);
const deadline = Date.now() + (Number(process.env.OG_BUDGET_MINUTES) || 40) * 60_000;

const indexHtmlPath = path.join(DIST, 'index.html');
if (!fs.existsSync(indexHtmlPath)) {
  console.error('dist/index.html is missing: run `npm run build` first.');
  process.exit(1);
}
const template = fs.readFileSync(indexHtmlPath, 'utf8');

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** index.html with this page's title, description and image. */
function pageHtml({ title, description, image, url }) {
  let html = template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/, `$1${esc(description)}$2`)
    .replace(/(<meta\s+property="og:title"\s+content=")[^"]*(")/, `$1${esc(title)}$2`)
    .replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/, `$1${esc(description)}$2`)
    .replace(/(<meta\s+name="twitter:title"\s+content=")[^"]*(")/, `$1${esc(title)}$2`)
    .replace(/(<meta\s+property="og:type"\s+content=")[^"]*(")/, `$1article$2`);
  const extra = [
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta property="og:image:width" content="${OG_WIDTH}" />`,
    `<meta property="og:image:height" content="${OG_HEIGHT}" />`,
    `<meta property="og:image:type" content="image/jpeg" />`,
    `<meta property="og:image:alt" content="${esc(title)}" />`,
    `<meta name="twitter:description" content="${esc(description)}" />`,
    `<meta name="twitter:image" content="${esc(image)}" />`,
  ]
    .map((l) => `    ${l}\n`)
    .join('');
  return html.replace(/\n\s*<\/head>/, `\n${extra}  </head>`);
}

/** /profile/mbappe -> dist/profile/mbappe.html (Pages serves it without the extension). */
function writePage(appPath, html) {
  const file = path.join(DIST, `${appPath.replace(/^\/+/, '')}.html`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
}

function writeImage(rel, dataUrl) {
  const file = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
}

// --- local server, reached under the live address -------------------------

const server = await createServer({
  root: ROOT,
  base: basePath,
  logLevel: 'warn',
  server: { port: 0, hmr: false, watch: null },
});
await server.listen();
const local = new URL(server.resolvedUrls.local[0]);

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  deviceScaleFactor: 1,
  serviceWorkers: 'block',
});
await context.route(`${site.origin}/**`, async (route) => {
  const u = new URL(route.request().url());
  u.protocol = local.protocol;
  u.host = local.host;
  // A dropped connection must fail one request, not crash the whole run.
  // The local server drops the odd connection under load: retry before giving up,
  // or the card would be drawn without that crest or headshot.
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await route.fetch({ url: u.toString() });
      await route.fulfill({ response });
      return;
    } catch (err) {
      if (attempt < 3) continue;
      console.warn(`request failed: ${u.pathname}: ${err.message.split('\n')[0]}`);
      await route.abort().catch(() => {});
      return;
    }
  }
});

async function openApp() {
  const page = await context.newPage();
  page.on('pageerror', (err) => console.warn('page error:', err.message));
  // The share dialog only offers the story format; this asks it for the wide card a link preview needs.
  await page.addInitScript(() => {
    window.__TM_SHARE_ASPECT = '16:9';
  });
  await page.goto(`${siteUrl}/`, { waitUntil: 'load', timeout: 120_000 });
  await page.waitForFunction(() => !document.querySelector('[aria-label="Loading players"]'), null, {
    timeout: 120_000,
  });
  return page;
}

const first = await openApp();

// What to make: every player, plus the home page's debates both ways round.
const jobs = await first.evaluate(async (base) => {
  const repo = await import(`${base}src/services/playerRepository.ts`);
  const links = await import(`${base}src/lib/playerLinks.ts`);
  const debates = await import(`${base}src/lib/debates.ts`);
  const poster = await import(`${base}src/lib/poster.ts`);
  const { players } = await repo.loadDataset();
  const index = links.buildPlayerLinkIndex(players);

  const out = [];
  for (const p of [...players].sort((a, b) => b.minutes - a.minutes)) {
    const paths = [...new Set([links.shortProfilePath(index, p), links.profilePath(index, p)])];
    out.push({ kind: 'profile', name: p.name, named: [p.name], paths, image: `og/profile/${index.slugOf(p)}.jpg` });
  }

  const pairs = new Map();
  const addPair = (a, b) => {
    if (!a || !b || a.id === b.id) return;
    for (const [x, y] of [
      [a, b],
      [b, a],
    ]) {
      const key = `${x.id}|${y.id}`;
      if (pairs.has(key)) continue;
      const paths = [...new Set([links.shortVsPath(index, x, y), links.vsPath(index, x, y)])];
      pairs.set(key, {
        kind: 'vs',
        name: `${x.lastName} vs ${y.lastName}`,
        // The names as the card's post line prints them ("Jr." is not a surname).
        named: [poster.posterSurname(x), poster.posterSurname(y)],
        paths,
        image: `og/vs/${index.slugOf(x)}-vs-${index.slugOf(y)}.jpg`,
      });
    }
  };
  // This week's debate first, so it is the picture the home page shares with; then the rest
  // of the editorial list, and the pair the page falls back to when that list runs dry.
  const lead = debates.currentDebate(players, repo.roleScoreOf);
  if (lead) addPair(lead.playerA, lead.playerB);
  const byFotmobId = new Map(players.map((p) => [p.fotmobId, p]));
  for (const entry of debates.DEBATE_ENTRIES) {
    const a = byFotmobId.get(entry.a);
    const b = byFotmobId.get(entry.b);
    if (a && b && (a.roleGroup === 'GK') === (b.roleGroup === 'GK')) addPair(a, b);
  }
  const auto = debates.fallbackDebate(players, repo.roleScoreOf, new Date());
  if (auto) addPair(auto.playerA, auto.playerB);
  return { profiles: out, matchups: [...pairs.values()] };
}, basePath);

const queue = [...jobs.matchups, ...jobs.profiles.slice(0, limit)];
console.log(`Link previews: ${jobs.matchups.length} matchups, ${Math.min(limit, jobs.profiles.length)} profiles.`);

/** Opens one page in the running app, presses Share, returns the card and its post line (names and season). */
async function capture(page, job) {
  const go = (href) =>
    page.evaluate((h) => {
      window.history.pushState(null, '', h);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, href);
  // Through the index first, so the profile / VS view unmounts and its peer
  // data is loaded afresh: a view kept mounted holds the previous player's
  // benchmark (and Share stays enabled) until its effects catch up.
  await go(basePath);
  await page.waitForFunction(
    () => !document.querySelector('button[aria-label="Share card"], button[aria-label="Share this result"]'),
    null,
    { timeout: 30_000 }
  );
  await go(`${basePath.replace(/\/$/, '')}${job.paths[0]}`);

  const expectTitle = job.kind === 'profile' ? `${job.name} — Profile` : `${job.name} — VS`;
  await page.waitForFunction((t) => document.title.startsWith(t), expectTitle, { timeout: 30_000 });

  const shareLabel = job.kind === 'profile' ? 'Share card' : 'Share this result';
  const share = page.locator(`button[aria-label="${shareLabel}"]:not([disabled])`).first();
  await share.waitFor({ state: 'visible', timeout: 30_000 });
  await share.click();

  const dialog = page.locator('[role="dialog"][aria-label="Share"]');
  // The preview is the finished PNG once it is an <img> at full opacity.
  await page.waitForFunction(
    () => {
      const img = document.querySelector('[role="dialog"] img[alt="Share card preview"]');
      return img && img.complete && img.naturalWidth > 0 && img.naturalWidth > img.naturalHeight && !img.className.includes('opacity-60');
    },
    null,
    { timeout: 60_000 }
  );

  const result = await page.evaluate(
    ({ w, h }) => {
      const img = document.querySelector('[role="dialog"] img[alt="Share card preview"]');
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
      const x = document.querySelector('[role="dialog"] a[aria-label="Share to X"]');
      const text = x ? new URL(x.href).searchParams.get('text') : '';
      return { dataUrl: canvas.toDataURL('image/jpeg', 0.8), text, title: document.title };
    },
    { w: OG_WIDTH, h: OG_HEIGHT }
  );

  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached', timeout: 10_000 });
  // The post line comes from the card's own data ("Saliba vs van Dijk, 2026/27"),
  // so it must name everyone on this page. The title is no check: it was waited
  // on above.
  if (!result.text || !job.named.every((n) => result.text.includes(n))) {
    throw new Error(`card text "${result.text}" does not match ${job.name}`);
  }
  return result;
}

let done = 0;
let failed = 0;
let fallbackImage = null;

async function worker(page) {
  for (;;) {
    if (Date.now() > deadline) return;
    const job = queue.shift();
    if (!job) return;
    try {
      const { dataUrl, text, title } = await capture(page, job);
      writeImage(job.image, dataUrl);
      const image = `${siteUrl}/${job.image}`;
      if (job.kind === 'vs' && !fallbackImage) fallbackImage = image;
      // Names and season only, the same line the share dialog posts.
      const description = text || `${job.name}, 2026/27`;
      for (const p of job.paths) {
        writePage(p, pageHtml({ title, description, image, url: `${siteUrl}${p}` }));
      }
    } catch (err) {
      failed += 1;
      console.warn(`skipped ${job.paths[0]}: ${err.message.split('\n')[0]}`);
      // A stuck dialog would fail every later job on this page.
      await page.keyboard.press('Escape').catch(() => {});
    }
    done += 1;
    if (done % 50 === 0) console.log(`  ${done}/${done + queue.length}`);
  }
}

const pages = [first];
for (let i = 1; i < workers; i++) pages.push(await openApp());
await Promise.all(pages.map(worker));

// The home page and every address without its own file show one of the debates.
if (fallbackImage) {
  const withImage = (html) =>
    html.replace(
      '</head>',
      `    <meta property="og:image" content="${esc(fallbackImage)}" />\n` +
        `    <meta property="og:image:width" content="${OG_WIDTH}" />\n` +
        `    <meta property="og:image:height" content="${OG_HEIGHT}" />\n` +
        `    <meta name="twitter:image" content="${esc(fallbackImage)}" />\n  </head>`
    );
  for (const f of ['index.html', '404.html']) {
    const file = path.join(DIST, f);
    if (fs.existsSync(file)) fs.writeFileSync(file, withImage(fs.readFileSync(file, 'utf8')));
  }
}

await browser.close();
await server.close();
if (queue.length) console.log(`Time budget reached: ${queue.length} lower-minute players left on the site-wide image.`);
console.log(`Link previews done: ${done - failed} written, ${failed} skipped.`);
if (failed > done / 10) process.exit(1);
