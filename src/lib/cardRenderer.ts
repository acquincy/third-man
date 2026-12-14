import { cardFor, compShortOf, type SeasonCard } from '../services/playerRepository';
import { FRAME_INSET, PANEL_INSET, panelPath, shieldPath } from './cardShape';
import { flagUrlFor } from './flags';
import type { PercentileProfile, Player, StatMode } from '../types/player';
import { getClubColors } from './clubColors';
import { posterSurname, type PlayerClaim } from './poster';
import { formatShortClubName } from './clubs';
import { getClubLogoUrl } from './clubLogos';
import { loadHeadshotImage } from './headshots';
import { formatMetric, metricLabel, metricValue } from './metrics';
import { RARITY_LABEL, type MetricDef, type Rarity, type RoundOutcome, type VsResult } from './stats';
import {
  BRAND_LOGO_COLOR,
  THIRD_MAN_WORDMARK_GLYPHS,
  THREE_MEN_FILLS,
  THREE_MEN_PATHS,
  WORDMARK_SLANT,
  WORDMARK_VIEWBOX_HEIGHT,
} from './brandMark';

export type CardAspectRatio = '16:9' | '4:5' | '9:16';

export interface ProfileHeadlineStat {
  label: string;
  value: string;
}

export interface ProfileRadarAxis {
  label: string;
  shortLabel: string;
  pct: number | null;
  value: string;
  isTop: boolean;
}

export interface ProfileCardPayload {
  kind: 'profile';
  profile: PercentileProfile;
  headlineStats?: ProfileHeadlineStat[];
  radarAxes?: ProfileRadarAxis[];
  customHeadline?: string;
  showGridTexture?: boolean;
  /** Not drawn any more: the poster carries no generated headline. Kept for callers. */
  claim?: PlayerClaim | null;
  /** The season card on the page: rarity, archetype, skills and strengths. */
  card?: SeasonCard;
  /** Page address printed on the card, without the scheme. */
  linkText?: string;
}

export interface VsRadarAxis {
  label: string;
  pctA: number | null;
  pctB: number | null;
}

/** One VS round as displayed. The values follow the Totals / Per 90 toggle; the winner never does. */
export interface VsComparisonRow {
  metric: MetricDef;
  plainLabel: string;
  valA: number | null;
  valB: number | null;
  formattedA: string;
  formattedB: string;
  widthA: number;
  widthB: number;
  relativeGap: number;
  /** Who won the round, decided on per-90 / rate values. 'none' for a draw or a void round. */
  winner: 'A' | 'B' | 'none';
  outcome: RoundOutcome;
}

export interface VsCardPayload {
  kind: 'vs';
  playerA: Player;
  playerB: Player;
  rows: VsComparisonRow[];
  /** Not drawn any more: the poster carries no score and no verdict. Kept for callers. */
  score?: VsResult['score'];
  verdict?: VsResult['verdict'];
  radarAxes?: VsRadarAxis[];
  mode: StatMode;
  /** The two season cards on the page. */
  cardA?: SeasonCard;
  cardB?: SeasonCard;
  customHeadline?: string;
  showGridTexture?: boolean;
  /** Page address printed on the card, without the scheme. */
  linkText?: string;
}

export type ExportCardPayload = ProfileCardPayload | VsCardPayload;

/** The site's matte black tokens (the @theme block in src/index.css), for the canvas. */
const COLORS = {
  bg: '#0a0a0a',
  sunken: '#060606',
  surface: '#121212',
  surfaceAlt: '#1b1b1b',
  lineSoft: 'rgba(242, 240, 234, 0.06)',
  hairline: 'rgba(242, 240, 234, 0.09)',
  hairlineStrong: 'rgba(242, 240, 234, 0.15)',
  ink: '#f2f0ea',
  muted: '#a6a59f',
  signal: '#f5d500',
  track: 'rgba(242, 240, 234, 0.07)',
  rival: '#5ab8ff',
  halfway: 'rgba(242, 240, 234, 0.42)',
};

const DISPLAY = '"Big Shoulders Display", "Barlow Condensed", "Arial Narrow", sans-serif';
const SANS = '"Inter", system-ui, sans-serif';

function drawThirdManMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  const scale = size / 24;
  ctx.scale(scale, scale);
  THREE_MEN_PATHS.forEach((d, i) => {
    ctx.fillStyle = THREE_MEN_FILLS[i] ?? BRAND_LOGO_COLOR;
    ctx.fill(new Path2D(d));
  });

  ctx.restore();
}

function drawThirdManWordmark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
  color: string
) {
  ctx.save();
  ctx.translate(x, y);
  const scale = height / WORDMARK_VIEWBOX_HEIGHT;
  ctx.scale(scale, scale);
  // Forward lean, matching the header wordmark
  ctx.transform(1, 0, -WORDMARK_SLANT, 1, WORDMARK_SLANT * WORDMARK_VIEWBOX_HEIGHT, 0);

  for (const glyph of THIRD_MAN_WORDMARK_GLYPHS) {
    ctx.save();
    ctx.fillStyle = glyph.accent ? BRAND_LOGO_COLOR : color;
    ctx.translate(glyph.x, 0);
    ctx.fill(new Path2D(glyph.d));
    ctx.restore();
  }

  ctx.restore();
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  fontTemplate: (size: number) => string,
  startSize: number,
  minSize: number
): number {
  let size = startSize;
  while (size > minSize) {
    ctx.font = fontTemplate(size);
    if (ctx.measureText(text).width <= maxWidth) return size;
    size -= 2;
  }
  ctx.font = fontTemplate(minSize);
  return minSize;
}

/* ------------------------------------------------------------------
   Flat card kit: the scoreboard language of the app, drawn on canvas.
   Solid ground, hairline boxes, square-ended bars, one dashed halfway
   line for the median.
   ------------------------------------------------------------------ */

/** ink-4: the side that is behind on a row. */
const LOSER = '#8e8d87';
/** ink-2 */
const SOFT = '#cbc9c2';
const SHIELD_PATH = 'M10 1 18.5 3.6V11c0 5.4-3.7 9.7-8.5 12-4.8-2.3-8.5-6.6-8.5-12V3.6L10 1Z';

function roundedPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Flat bar with 2px ends. */
function drawBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  alpha = 1
) {
  if (w <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  roundedPath(ctx, x, y, w, h, 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

/** The halfway line: a dashed vertical marking the median. */
function drawHalfwayLine(ctx: CanvasRenderingContext2D, x: number, top: number, bottom: number) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(Math.round(x) + 0.5, top);
  ctx.lineTo(Math.round(x) + 0.5, bottom);
  ctx.strokeStyle = COLORS.halfway;
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  ctx.stroke();
  ctx.restore();
}

/** Crests preloaded by renderCardToCanvas, keyed by squad name. */
const cardLogos = new Map<string, HTMLImageElement>();

/** Drawn width of the club mark: crests are square, the fallback shield is 5:6. */
function clubBadgeWidth(squad: string, size: number): number {
  return cardLogos.has(squad) ? size : (size * 20) / 24;
}

/** Club crest when available, else the two-tone kit-colour shield the app falls back to. */
function drawClubBadge(
  ctx: CanvasRenderingContext2D,
  squad: string,
  x: number,
  y: number,
  size: number
) {
  const logo = cardLogos.get(squad);
  if (logo) {
    const scale = Math.min(size / logo.naturalWidth, size / logo.naturalHeight);
    const lw = logo.naturalWidth * scale;
    const lh = logo.naturalHeight * scale;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(logo, x + (size - lw) / 2, y + (size - lh) / 2, lw, lh);
    ctx.restore();
    return;
  }
  const { primary, secondary } = getClubColors(squad);
  const shield = new Path2D(SHIELD_PATH);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.save();
  ctx.clip(shield);
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 10, 24);
  ctx.fillStyle = secondary;
  ctx.fillRect(10, 0, 10, 24);
  ctx.restore();
  ctx.strokeStyle = 'rgba(242, 240, 234, 0.4)';
  ctx.lineWidth = 1;
  ctx.stroke(shield);
  ctx.restore();
}

/* ------------------------------------------------------------------
   Share cards. The season card from the page, drawn on canvas, in three
   formats: two cards and the stat tape for a head-to-head, one card and
   its strengths for a profile. The page address is printed on each.
   ------------------------------------------------------------------ */

type PosterFormat = 'land' | 'port' | 'story';

/** A #RRGGBB colour at the given opacity. */
function withAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** Tier finishes for the shield, matching .fc-card in index.css. */
const TIER: Record<
  Rarity,
  { foil: string[]; body: string[]; ink: string; ink2: string; line: string; glow: string; panel: string }
> = {
  base: {
    foil: ['#E9BD92', '#7A4A2C', '#D9A676', '#5E3720'],
    body: ['#DCAB80', '#BB8459', '#A36F47', '#C9966A'],
    ink: '#2B170A',
    ink2: 'rgba(43, 23, 10, 0.72)',
    line: 'rgba(43, 23, 10, 0.3)',
    glow: 'rgba(255, 236, 214, 0.5)',
    panel: 'rgba(255, 226, 196, 0.2)',
  },
  rare: {
    foil: ['#FFFFFF', '#8E97A6', '#EEF1F5', '#6F7887'],
    body: ['#F3F5F8', '#CFD5DE', '#B7BEC9', '#E2E6EC'],
    ink: '#14171C',
    ink2: 'rgba(20, 23, 28, 0.7)',
    line: 'rgba(20, 23, 28, 0.26)',
    glow: 'rgba(255, 255, 255, 0.7)',
    panel: 'rgba(255, 255, 255, 0.3)',
  },
  elite: {
    foil: ['#FFF1B8', '#B98A25', '#F7DC84', '#8F6514'],
    body: ['#F8E6A2', '#E3BE5E', '#CFA441', '#F1D67F'],
    ink: '#2A1D05',
    ink2: 'rgba(42, 29, 5, 0.72)',
    line: 'rgba(42, 29, 5, 0.3)',
    glow: 'rgba(255, 249, 220, 0.7)',
    panel: 'rgba(255, 246, 206, 0.32)',
  },
  icon: {
    foil: ['#8FF0DE', '#8FB6FF', '#D7A8FF', '#FFD98A', '#8FF0DE'],
    body: ['#FCF9F2', '#EEE5D1', '#E3D7BC', '#F7F1E3'],
    ink: '#2B2210',
    ink2: 'rgba(43, 34, 16, 0.7)',
    line: 'rgba(43, 34, 16, 0.26)',
    glow: 'rgba(255, 255, 255, 0.8)',
    panel: 'rgba(255, 253, 247, 0.45)',
  },
};

/** A percentile as a bar growing from the halfway line, as on the page. */
function drawHalfwayBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pct: number,
  track: string
) {
  roundedPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = track;
  ctx.fill();
  const mid = x + w / 2;
  const len = (Math.abs(pct - 50) / 100) * w;
  ctx.fillStyle = pct >= 50 ? COLORS.ink : LOSER;
  if (pct >= 50) ctx.fillRect(mid, y, len, h);
  else ctx.fillRect(mid - len, y, len, h);
  drawHalfwayLine(ctx, mid, y - h * 0.7, y + h * 1.7);
}

/** Flags for the card's base row, loaded before drawing (see renderCardToCanvas). */
const cardFlags = new Map<string, HTMLImageElement>();

function gradientAcross(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  colors: string[],
  stops?: number[]
): CanvasGradient {
  const g = ctx.createLinearGradient(x, y, x + w * 0.75, y + h);
  colors.forEach((c, i) => g.addColorStop(stops?.[i] ?? i / (colors.length - 1), c));
  return g;
}

/**
 * The player cut-out, standing on the bottom of its box. With `fade`, it fades out over its last
 * fifth; without, the caller clips it.
 */
function drawCutout(
  ctx: CanvasRenderingContext2D,
  player: Player,
  img: HTMLImageElement | null,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  ink: string,
  fade = true
) {
  if (!img || img.naturalWidth === 0 || typeof document === 'undefined') {
    const initials =
      ((player.firstName.trim()[0] ?? '') + (player.lastName.trim()[0] ?? '')).toUpperCase() || '?';
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.font = `800 ${Math.round(bh * 0.5)}px ${DISPLAY}`;
    ctx.fillText(initials, bx + bw / 2, by + bh * 0.92);
    ctx.restore();
    return;
  }
  const scale = Math.min(bw / img.naturalWidth, bh / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  const off = document.createElement('canvas');
  const k = 2;
  off.width = Math.ceil(bw * k);
  off.height = Math.ceil(bh * k);
  const o = off.getContext('2d');
  if (!o) return;
  o.scale(k, k);
  o.imageSmoothingQuality = 'high';
  o.drawImage(img, (bw - dw) / 2, bh - dh, dw, dh);
  if (fade) {
    o.globalCompositeOperation = 'destination-in';
    const g = o.createLinearGradient(0, 0, 0, bh);
    g.addColorStop(0, '#000');
    g.addColorStop(0.8, '#000');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    o.fillStyle = g;
    o.fillRect(0, 0, bw, bh);
  }
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.3)';
  ctx.shadowBlur = bw * 0.04;
  ctx.shadowOffsetY = bw * 0.02;
  ctx.drawImage(off, bx, by, bw, bh);
  ctx.restore();
}

/**
 * The season card: the same FC-style shield as the page's PlayerCard. `w` sets every size (the
 * card is 5:7); positions are in the page card's cqw units (`u` = 1% of the width).
 */
function drawSeasonCard(
  ctx: CanvasRenderingContext2D,
  card: SeasonCard,
  headshot: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  _ground: string
) {
  const { player } = card;
  const u = w / 100;
  const h = w * 1.4;
  const tier = TIER[card.rarity];
  const surname = posterSurname(player).toUpperCase();
  const at = (px: number, py: number) => [x + px * u, y + py * u] as const;

  // Foil band. Its shadow is layered: a wide soft one far below, a mid one, and a tight
  // contact shadow, so the card reads as an object standing off the page.
  ctx.save();
  ctx.translate(x, y);
  const outer = new Path2D(shieldPath(w, h));
  const foil = gradientAcross(ctx, 0, 0, w, h, tier.foil);
  for (const [alpha, blur, drop] of [
    [0.55, 16, 11],
    [0.5, 6, 4],
    [0.6, 1.4, 1],
  ] as const) {
    ctx.shadowColor = `rgba(0,0,0,${alpha})`;
    ctx.shadowBlur = blur * u;
    ctx.shadowOffsetY = drop * u;
    ctx.fillStyle = foil;
    ctx.fill(outer);
  }
  ctx.restore();

  // Bevelled rim: light catches the top of the band, the bottom falls into shade, and a thin
  // bright line runs round the outer edge.
  ctx.save();
  ctx.translate(x, y);
  ctx.clip(outer);
  const bevel = ctx.createLinearGradient(0, 0, w * 0.35, h);
  bevel.addColorStop(0, 'rgba(255,255,255,0.5)');
  bevel.addColorStop(0.3, 'rgba(255,255,255,0)');
  bevel.addColorStop(0.7, 'rgba(0,0,0,0)');
  bevel.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = bevel;
  ctx.fillRect(0, 0, w, h);
  const edge = ctx.createLinearGradient(0, 0, 0, h);
  edge.addColorStop(0, 'rgba(255,255,255,0.75)');
  edge.addColorStop(0.5, 'rgba(255,255,255,0.12)');
  edge.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.strokeStyle = edge;
  ctx.lineWidth = Math.max(1.5, 0.7 * u);
  ctx.stroke(outer);
  ctx.restore();

  // Body, clipped to the inner edge
  ctx.save();
  ctx.translate(x, y);
  ctx.clip(new Path2D(shieldPath(w, h, FRAME_INSET)));
  ctx.fillStyle = gradientAcross(ctx, 0, 0, w, h, tier.body, [0, 0.38, 0.64, 1]);
  ctx.fillRect(0, 0, w, h);
  if (!player.qualified) {
    // Under the minutes bar: a little duller, as on the page.
    ctx.fillStyle = 'rgba(128, 118, 108, 0.22)';
    ctx.fillRect(0, 0, w, h);
  }
  const glow = ctx.createRadialGradient(60 * u, 42 * u, 0, 60 * u, 42 * u, 55 * u);
  glow.addColorStop(0, tier.glow);
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);
  ctx.clip(new Path2D(shieldPath(w, h, FRAME_INSET)));
  ctx.translate(-x, -y);

  // The player on a tinted panel shaped like the shield, cut at the neck, with a hairline edge (as on the page's PlayerCard)
  ctx.save();
  const panel = new Path2D();
  panel.addPath(new Path2D(panelPath(w, h, PANEL_INSET, 81)), new DOMMatrix().translate(x, y));
  ctx.fillStyle = tier.panel;
  ctx.fill(panel);
  ctx.clip(panel);
  drawCutout(ctx, player, headshot, x + 23 * u, y + 9 * u, 74 * u, 78 * u, tier.ink, false);
  ctx.strokeStyle = withAlpha(tier.ink, 0.16);
  ctx.lineWidth = Math.max(2, 0.6 * u);
  ctx.stroke(panel);
  ctx.restore();

  // Sheen, held still: one soft diagonal band of light across the face, a faint second one
  // behind it, and shade gathering towards the base. Then the inner lip of the rim.
  const sheen = ctx.createLinearGradient(x - 10 * u, y + 20 * u, x + 80 * u, y + 86 * u);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.3, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.43, 'rgba(255,255,255,0.2)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.05)');
  sheen.addColorStop(0.56, 'rgba(255,255,255,0.11)');
  sheen.addColorStop(0.66, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h);
  const shade = ctx.createLinearGradient(0, y + 70 * u, 0, y + h);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(0,0,0,0.14)');
  ctx.fillStyle = shade;
  ctx.fillRect(x, y, w, h);
  {
    const lip = new Path2D();
    lip.addPath(new Path2D(shieldPath(w, h, FRAME_INSET)), new DOMMatrix().translate(x, y));
    const lipLine = ctx.createLinearGradient(0, y, 0, y + h);
    lipLine.addColorStop(0, 'rgba(0,0,0,0.38)');
    lipLine.addColorStop(0.55, 'rgba(0,0,0,0.12)');
    lipLine.addColorStop(1, 'rgba(255,255,255,0.4)');
    ctx.strokeStyle = lipLine;
    ctx.lineWidth = Math.max(1.5, 0.9 * u);
    ctx.stroke(lip);
  }

  // Position, Early tag (no overall is printed)
  const colX = x + 18.5 * u;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = tier.ink;
  ctx.font = `800 ${9 * u}px ${DISPLAY}`;
  ctx.fillText(player.roleGroup, colX, y + 22.7 * u);
  if (!player.qualified && player.comp !== 'all') {
    ctx.font = `700 ${2.6 * u}px ${SANS}`;
    const tw = ctx.measureText('EARLY').width + 2.4 * u;
    roundedPath(ctx, colX - tw / 2, y + 25.2 * u, tw, 3.6 * u, 0.8 * u);
    ctx.strokeStyle = tier.line;
    ctx.lineWidth = Math.max(1, 0.25 * u);
    ctx.stroke();
    ctx.fillText('EARLY', colX, y + 27.9 * u);
  }

  // Name
  const nameSize = fitText(ctx, surname, 86 * u, (sz) => `800 ${sz}px ${DISPLAY}`, Math.round(10.5 * u), 10);
  ctx.fillStyle = tier.ink;
  ctx.fillText(surname, x + 50 * u, y + 85.5 * u + nameSize * 0.86);

  // Stat row
  ctx.fillStyle = tier.line;
  ctx.fillRect(...at(12, 97.5), 76 * u, Math.max(1, 0.2 * u));
  const colW = 88 / 6;
  card.face.forEach((s, i) => {
    const cx = x + (6 + colW * i + colW / 2) * u;
    ctx.fillStyle = tier.ink2;
    ctx.font = `700 ${3.4 * u}px ${SANS}`;
    ctx.fillText(s.label, cx, y + 102.6 * u);
    ctx.fillStyle = tier.ink;
    ctx.font = `900 ${7.4 * u}px ${DISPLAY}`;
    ctx.fillText(s.value, cx, y + 110.6 * u);
  });
  ctx.fillStyle = tier.line;
  ctx.fillRect(...at(32, 114.5), 36 * u, Math.max(1, 0.2 * u));

  // Base row: flag · league · crest
  const league = compShortOf(player);
  const flag = cardFlags.get(player.nationCode);
  const gap = 2.6 * u;
  const flagW = flag ? 5.9 * u : 0;
  ctx.font = `700 ${3.2 * u}px ${SANS}`;
  const codeW = flag ? 0 : ctx.measureText(player.nationCode).width;
  const leagueW = league ? ctx.measureText(league).width : 0;
  const crestW = clubBadgeWidth(player.squad, 5.6 * u);
  const parts = [flag ? flagW : codeW, leagueW, crestW].filter((v) => v > 0);
  let cursor = x + 50 * u - (parts.reduce((a, b) => a + b, 0) + gap * (parts.length - 1)) / 2;
  const mid = y + 119.8 * u;
  ctx.textAlign = 'left';
  ctx.fillStyle = tier.ink;
  if (flag) {
    ctx.save();
    roundedPath(ctx, cursor, mid - 2.2 * u, flagW, 4.4 * u, 0.5 * u);
    ctx.clip();
    ctx.drawImage(flag, cursor, mid - 2.2 * u, flagW, 4.4 * u);
    ctx.restore();
    cursor += flagW + gap;
  } else if (codeW) {
    ctx.fillText(player.nationCode, cursor, mid + 1.15 * u);
    cursor += codeW + gap;
  }
  if (league) {
    ctx.fillText(league, cursor, mid + 1.15 * u);
    cursor += leagueW + gap;
  }
  drawClubBadge(ctx, player.squad, cursor, mid - 2.8 * u, 5.6 * u);
  ctx.restore();
}

function drawTopBar(
  ctx: CanvasRenderingContext2D,
  w: number,
  pad: number,
  barH: number,
  k: number,
  tag: string
) {
  const markH = 32 * k;
  const top = (barH - markH) / 2;
  drawThirdManMark(ctx, pad - 2 * k, top, markH);
  drawThirdManWordmark(ctx, pad + 34 * k, top + 7 * k, 20 * k, COLORS.ink);
  ctx.textAlign = 'right';
  ctx.font = `500 ${13 * k}px ${SANS}`;
  ctx.fillStyle = COLORS.muted;
  ctx.fillText(tag, w - pad, barH / 2 + 5 * k);
}

/** The way back: the page address, printed on every card. */
function drawFooter(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pad: number,
  footH: number,
  k: number,
  link: string | undefined,
  note: string
) {
  const top = h - footH;
  ctx.fillStyle = COLORS.hairline;
  ctx.fillRect(pad, Math.round(top), w - pad * 2, 1);
  const base = top + footH / 2 + 5 * k;
  ctx.textAlign = 'left';
  if (link) {
    ctx.fillStyle = COLORS.signal;
    ctx.fillRect(pad, base - 11 * k, 4 * k, 13 * k);
    fitText(ctx, link, w - pad * 2 - 260 * k, (sz) => `600 ${sz}px ${SANS}`, Math.round(15 * k), 10);
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(link, pad + 12 * k, base);
  }
  ctx.textAlign = 'right';
  ctx.font = `500 ${12 * k}px ${SANS}`;
  ctx.fillStyle = COLORS.muted;
  ctx.fillText(note, w - pad, base);
}

/** A matte panel, as `.panel` on the site: one step above the page, a hairline, a faint top light. */
function drawPanel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  roundedPath(ctx, x, y, w, h, r);
  ctx.fillStyle = COLORS.surface;
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundedPath(ctx, x + 0.5, y + 0.5, w - 1, h - 1, r);
  ctx.strokeStyle = COLORS.hairline;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.fillRect(x, y + 1, w, 1);
  ctx.restore();
}

/** The rows the tape prints: the page's own order, without the ones neither player has a figure for. */
function pickTapeRows(rows: VsComparisonRow[], count: number): VsComparisonRow[] {
  return rows.filter((r) => r.valA !== null || r.valB !== null).slice(0, count);
}

/** Tale of the tape: value, bar, label, bar, value. Sides keep the page's colours. */
function drawTape(
  ctx: CanvasRenderingContext2D,
  rows: VsComparisonRow[],
  x: number,
  y: number,
  w: number,
  h: number,
  k: number,
  compact: boolean,
  labelWidth?: number
) {
  if (rows.length === 0) return;
  const rowH = h / rows.length;
  let valSize = Math.min((compact ? 30 : 40) * k, rowH * 0.7);
  const labelSize = (compact ? 13 : 15) * k;
  const labelW = labelWidth ?? (compact ? 190 : 250) * k;
  // The value column is as wide as the widest figure, so long ones never run into the bars.
  const widest = () => {
    ctx.font = `800 ${valSize}px ${DISPLAY}`;
    return Math.max(
      ...rows.flatMap((r) => [ctx.measureText(r.formattedA).width, ctx.measureText(r.formattedB).width])
    );
  };
  const maxValW = w * 0.2;
  let textW = widest();
  if (textW > maxValW) {
    valSize *= maxValW / textW;
    textW = widest();
  }
  const valW = Math.max((compact ? 46 : 64) * k, textW + 14 * k);
  const barH = Math.max(8, Math.min(14 * k, rowH * 0.24));
  const cx = x + w / 2;
  const leftStart = x + valW;
  const leftEnd = cx - labelW / 2;
  const rightStart = cx + labelW / 2;
  const maxBar = Math.max(24, leftEnd - leftStart);

  rows.forEach((row, i) => {
    const mid = y + i * rowH + rowH / 2;
    const aWins = row.winner === 'A';
    const bWins = row.winner === 'B';
    if (i > 0) {
      ctx.fillStyle = COLORS.lineSoft;
      ctx.fillRect(x, Math.round(mid - rowH / 2), w, 1);
    }
    ctx.font = `800 ${valSize}px ${DISPLAY}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = aWins ? COLORS.ink : LOSER;
    ctx.fillText(row.formattedA, x, mid + valSize * 0.36);
    ctx.textAlign = 'right';
    ctx.fillStyle = bWins ? COLORS.ink : LOSER;
    ctx.fillText(row.formattedB, x + w, mid + valSize * 0.36);

    ctx.textAlign = 'center';
    fitText(ctx, row.plainLabel, labelW - 14 * k, (sz) => `500 ${sz}px ${SANS}`, labelSize, 9);
    ctx.fillStyle = SOFT;
    ctx.fillText(row.plainLabel, cx, mid + labelSize * 0.36);

    const barY = mid - barH / 2;
    drawBar(ctx, leftStart, barY, maxBar, barH, COLORS.track);
    drawBar(ctx, rightStart, barY, maxBar, barH, COLORS.track);
    const wA = row.widthA > 0 ? Math.max(3, (row.widthA / 100) * maxBar) : 0;
    const wB = row.widthB > 0 ? Math.max(3, (row.widthB / 100) * maxBar) : 0;
    drawBar(ctx, leftEnd - wA, barY, wA, barH, COLORS.signal, aWins ? 1 : 0.35);
    drawBar(ctx, rightStart, barY, wB, barH, COLORS.rival, bWins ? 1 : 0.35);
  });
}

/** The VS lockup (slanted V, bolt, chamfered S) in a 38 × 22 box, as in VsEmblemIcon. */
const VS_EMBLEM_PATHS = [
  'M2.2 4H5.2L7.5 13.5L10.4 4H13.4L8.8 18H5.8L2.2 4Z',
  'M20.4 2L18.4 9.8H21.6L16 20L17.9 11.8H14.8L20.4 2Z',
  'M26.6 4H34.5L35.6 5.3L35 8.3H32.2L32.5 6.6H27.7L27.2 9.4H33.2L34.4 10.7L33.4 16.5L31.8 18H24.3L23.2 16.7L23.8 13.6H26.6L26.3 15.4H31L31.5 12.1H25.5L24.3 10.8L25.2 5.5L26.6 4Z',
];

/** The glowing yellow VS mark, `markH` tall, centred on (cx, cy). Nothing is printed with it. */
function drawVsMark(ctx: CanvasRenderingContext2D, cx: number, cy: number, markH: number) {
  const scale = markH / 22;
  ctx.save();
  ctx.translate(cx - (38 * scale) / 2, cy - markH / 2);
  ctx.scale(scale, scale);
  ctx.fillStyle = COLORS.signal;
  ctx.shadowColor = 'rgba(245, 213, 0, 0.55)';
  ctx.shadowBlur = markH * 0.28;
  for (const d of VS_EMBLEM_PATHS) ctx.fill(new Path2D(d));
  ctx.restore();
}

function renderVsCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  format: PosterFormat,
  payload: VsCardPayload,
  headshotA: HTMLImageElement | null,
  headshotB: HTMLImageElement | null
) {
  const { playerA, playerB, rows, mode, linkText } = payload;
  const cardA = payload.cardA ?? cardFor(playerA);
  const cardB = payload.cardB ?? cardFor(playerB);
  const land = format === 'land';
  const story = format === 'story';
  const k = land ? 1 : 1.3;
  const pad = land ? 40 : 56;
  const barH = land ? 60 : 96;
  const footH = land ? 54 : 84;
  // What the figures on the tape are, and how much football they come from.
  const sample = `${mode === 'total' ? 'Season totals' : 'Per 90'}  ·  ${playerA.lastName} ${playerA.minutes.toLocaleString(
    'en-US'
  )} min  ·  ${playerB.lastName} ${playerB.minutes.toLocaleString('en-US')} min`;

  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, w, h);
  // A Champions League or all-competitions comparison says so; a league one needs no label.
  const compTag =
    playerA.comp === 'ucl' ? 'Champions League ' : playerA.comp === 'combined' ? 'League + Champions League ' : '';
  drawTopBar(ctx, w, pad, barH, k, `Head to head  ·  ${compTag}2026/27`);

  let noteY: number;
  if (land) {
    // A card at each edge; between them the VS mark over the tape.
    const cardW = 310;
    const cardH = cardW * 1.4;
    const cardY = barH + 48;
    const colX = pad + cardW + 30;
    const colW = w - colX * 2;
    const tape = pickTapeRows(rows, 6);
    const markH = 62;
    const markGap = 22;
    const vPad = 8;
    const rowH = tape.length ? Math.min(60, (cardH - markH - markGap - vPad * 2) / tape.length) : 0;
    const panelH = tape.length ? rowH * tape.length + vPad * 2 : 0;
    const blockH = markH + (tape.length ? markGap + panelH : 0);
    const top = cardY + (cardH - blockH) / 2;
    // The panel first, so the cards' shadows fall on it and not the other way round.
    if (tape.length) {
      const panelY = top + markH + markGap;
      drawPanel(ctx, colX, panelY, colW, panelH, 14);
      drawTape(ctx, tape, colX + 18, panelY + vPad, colW - 36, rowH * tape.length, k, true, 150);
    }
    drawSeasonCard(ctx, cardA, headshotA, pad, cardY, cardW, COLORS.bg);
    drawSeasonCard(ctx, cardB, headshotB, w - pad - cardW, cardY, cardW, COLORS.bg);
    drawVsMark(ctx, w / 2, top + markH / 2, markH);
    noteY = h - footH - 15;
  } else {
    // The two cards side by side with the VS mark in the gap, the tape filling the rest.
    const gap = 120;
    const cardW = (w - pad * 2 - gap) / 2;
    const cardH = cardW * 1.4;
    const regionTop = barH + (story ? 34 : 14);
    const regionBottom = h - footH - (story ? 84 : 54);
    const vGap = story ? 64 : 38;
    const vPad = story ? 14 : 10;
    const tape = pickTapeRows(rows, story ? 10 : 7);
    const room = regionBottom - regionTop - cardH - vGap - vPad * 2;
    const rowH = tape.length ? Math.min(story ? 120 : 76, room / tape.length) : 0;
    const panelH = tape.length ? rowH * tape.length + vPad * 2 : 0;
    const total = cardH + (tape.length ? vGap + panelH : 0);
    const cardY = regionTop + Math.max(0, (regionBottom - regionTop - total) / 2);
    const panelY = cardY + cardH + vGap;
    if (tape.length) {
      drawPanel(ctx, pad, panelY, w - pad * 2, panelH, 18);
      drawTape(ctx, tape, pad + 30, panelY + vPad, w - pad * 2 - 60, rowH * tape.length, k, false);
    }
    drawSeasonCard(ctx, cardA, headshotA, pad, cardY, cardW, COLORS.bg);
    drawSeasonCard(ctx, cardB, headshotB, pad + cardW + gap, cardY, cardW, COLORS.bg);
    drawVsMark(ctx, w / 2, cardY + cardH * 0.46, 64);
    noteY = (tape.length ? panelY + panelH : cardY + cardH) + (story ? 44 : 34);
  }

  ctx.textAlign = 'center';
  fitText(ctx, sample, w - pad * 2, (sz) => `500 ${sz}px ${SANS}`, Math.round(12 * k), 9);
  ctx.fillStyle = COLORS.muted;
  ctx.fillText(sample, w / 2, noteY);

  drawFooter(ctx, w, h, pad, footH, k, linkText, 'Who you got?');
}

/** Strength rows: stat, per-90 value, bar from the halfway line, percentile. */
function drawStandings(
  ctx: CanvasRenderingContext2D,
  stats: SeasonCard['strengths'],
  x: number,
  y: number,
  w: number,
  rowH: number,
  k: number
) {
  stats.forEach((stat, i) => {
    const mid = y + i * rowH + rowH / 2;
    if (i > 0) {
      ctx.fillStyle = COLORS.lineSoft;
      ctx.fillRect(x, Math.round(mid - rowH / 2), w, 1);
    }
    const labelW = w * 0.4;
    ctx.textAlign = 'left';
    fitText(ctx, stat.label, labelW, (sz) => `500 ${sz}px ${SANS}`, Math.round(17 * k), 11);
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(stat.label, x, mid + 6 * k);

    const pctW = 54 * k;
    const valW = 74 * k;
    ctx.textAlign = 'right';
    ctx.font = `800 ${Math.min(34 * k, rowH * 0.62)}px ${DISPLAY}`;
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(String(stat.pct ?? '–'), x + w, mid + 11 * k);
    ctx.font = `500 ${14 * k}px ${SANS}`;
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(stat.value, x + w - pctW, mid + 6 * k);

    const barX = x + labelW + 16 * k;
    const barW = w - labelW - 16 * k - pctW - valW;
    if (stat.pct !== null && barW > 30) drawHalfwayBar(ctx, barX, mid - 3 * k, barW, 6 * k, stat.pct, COLORS.surfaceAlt);
  });
}

function renderProfileCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  format: PosterFormat,
  payload: ProfileCardPayload,
  headshot: HTMLImageElement | null
) {
  const { profile, headlineStats, linkText } = payload;
  const { player, peerLabel } = profile;
  const card = payload.card ?? cardFor(player);
  const land = format === 'land';
  const story = format === 'story';
  const k = land ? 1 : 1.3;
  const pad = land ? 40 : 56;
  const barH = land ? 60 : 96;
  const footH = land ? 54 : 84;
  const tiles = (headlineStats ?? []).slice(0, 3);
  const caption = `Percentiles among ${card.peerLabel || peerLabel}, on per-90 rates  ·  ${player.minutes.toLocaleString('en-US')} min`;

  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, w, h);
  const compText =
    player.comp === 'ucl' ? 'Champions League' : player.comp === 'combined' ? `${player.league} + Champions League` : player.league;
  drawTopBar(ctx, w, pad, barH, k, `${compText}  ·  2026/27`);

  /** The headline figures: a label over a large number, up to three. Returns the bottom. */
  const drawTiles = (x: number, top: number, width: number, align: 'left' | 'center', size: number): number => {
    if (tiles.length === 0) return top;
    ctx.textAlign = align;
    const colW = width / tiles.length;
    const base = top + 24 * k + size * 0.74;
    tiles.forEach((tile, i) => {
      const tx = align === 'left' ? x + i * colW : x + i * colW + colW / 2;
      if (i > 0) {
        ctx.fillStyle = COLORS.hairline;
        ctx.fillRect(Math.round(x + i * colW - (align === 'left' ? 22 * k : 0)), top, 1, base - top);
      }
      fitText(ctx, tile.label, colW - 30 * k, (sz) => `500 ${sz}px ${SANS}`, Math.round(14 * k), 10);
      ctx.fillStyle = COLORS.muted;
      ctx.fillText(tile.label, tx, top + 14 * k);
      fitText(ctx, tile.value, colW - 30 * k, (sz) => `800 ${sz}px ${DISPLAY}`, Math.round(size), 24);
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(tile.value, tx, base);
    });
    return base;
  };

  const heading = (text: string, x: number, y: number) => {
    ctx.textAlign = 'left';
    ctx.font = `500 ${14 * k}px ${SANS}`;
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(text, x, y);
  };

  /** Strengths in a panel between `top` and `bottom`, as many rows as fit up to `max`. */
  const drawStrengths = (x: number, top: number, width: number, bottom: number, max: number, maxRowH: number) => {
    const strengths = card.strengths.slice(0, max);
    if (strengths.length === 0) return;
    heading('Strengths', x, top);
    const panelY = top + 14 * k;
    const vPad = 8 * k;
    const rowH = Math.min(maxRowH, (bottom - panelY - vPad * 2) / strengths.length);
    drawPanel(ctx, x, panelY, width, rowH * strengths.length + vPad * 2, 14 * k);
    drawStandings(ctx, strengths, x + 20 * k, panelY + vPad, width - 40 * k, rowH, k);
  };

  if (land) {
    // The card on the left; name, headline figures and strengths beside it
    const cardW = 372;
    const cardY = barH + 10;
    const x = pad + cardW + 52;
    const width = w - x - pad;

    ctx.textAlign = 'left';
    const name = player.name.toUpperCase();
    const nameSize = fitText(ctx, name, width, (sz) => `800 ${sz}px ${DISPLAY}`, 72, 30);
    const nameBase = cardY + 20 + nameSize * 0.78;
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(name, x, nameBase);
    ctx.font = `500 17px ${SANS}`;
    ctx.fillStyle = SOFT;
    const sub = [`${RARITY_LABEL[card.rarity]} card`, card.archetype, formatShortClubName(player.squad)]
      .filter(Boolean)
      .join('  ·  ');
    ctx.fillText(sub, x, nameBase + 32);

    const tilesBottom = drawTiles(x, nameBase + 72, width, 'left', 84);
    drawStrengths(x, tilesBottom + 46, width, h - footH - 40, 4, 58);
    drawSeasonCard(ctx, card, headshot, pad, cardY, cardW, COLORS.bg);
    ctx.textAlign = 'left';
    fitText(ctx, caption, width, (sz) => `500 ${sz}px ${SANS}`, 12, 9);
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(caption, x, h - footH - 14);
  } else {
    // The card on top; headline figures and strengths under it
    const cardW = story ? 640 : 470;
    const cardY = barH + (story ? 60 : 16);
    drawSeasonCard(ctx, card, headshot, (w - cardW) / 2, cardY, cardW, COLORS.bg);
    const width = w - pad * 2;
    const y = drawTiles(pad, cardY + cardW * 1.4 + (story ? 76 : 44), width, 'center', story ? 124 : 88);
    drawStrengths(pad, y + (story ? 84 : 52), width, h - footH - (story ? 92 : 52), story ? 5 : 4, story ? 128 : 66);
    ctx.textAlign = 'center';
    fitText(ctx, caption, width, (sz) => `500 ${sz}px ${SANS}`, Math.round(12 * k), 9);
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(caption, w / 2, h - footH - (story ? 40 : 18));
  }

  drawFooter(ctx, w, h, pad, footH, k, linkText, card.archetype ?? `${player.league} 2026/27`);
}

export async function renderCardToCanvas(
  canvas: HTMLCanvasElement,
  payload: ExportCardPayload,
  aspect: CardAspectRatio
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.load) {
    // Canvas text silently falls back if a face was never used in the DOM,
    // so request every weight the card draws with.
    await Promise.all(
      [`900 48px ${DISPLAY}`, `800 48px ${DISPLAY}`, `500 14px ${SANS}`, `600 14px ${SANS}`].map(
        (face) => document.fonts.load(face).catch(() => undefined)
      )
    );
    await document.fonts.ready;
  }

  // Headshots are same-origin files, so drawing them keeps the canvas exportable.
  const squads =
    payload.kind === 'profile'
      ? [payload.profile.player.squad]
      : [payload.playerA.squad, payload.playerB.squad];
  cardLogos.clear();
  await Promise.all(
    squads.map(async (squad) => {
      const img = await loadHeadshotImage(getClubLogoUrl(squad));
      if (img && img.naturalWidth > 0) cardLogos.set(squad, img);
    })
  );
  const nations =
    payload.kind === 'profile'
      ? [payload.profile.player.nationCode]
      : [payload.playerA.nationCode, payload.playerB.nationCode];
  cardFlags.clear();
  await Promise.all(
    nations.map(async (code) => {
      const img = await loadHeadshotImage(flagUrlFor(code));
      if (img && img.naturalWidth > 0) cardFlags.set(code, img);
    })
  );

  const headshots = await Promise.all(
    payload.kind === 'profile'
      ? [loadHeadshotImage(payload.profile.player.headshotUrl)]
      : [loadHeadshotImage(payload.playerA.headshotUrl), loadHeadshotImage(payload.playerB.headshotUrl)]
  );

  const logicalW = aspect === '16:9' ? 1200 : 1080;
  const logicalH = aspect === '16:9' ? 675 : aspect === '4:5' ? 1350 : 1920;
  const format: PosterFormat = aspect === '16:9' ? 'land' : aspect === '4:5' ? 'port' : 'story';
  const dpr = 2; // 2x high-DPI crispness for X/Twitter uploads

  canvas.width = logicalW * dpr;
  canvas.height = logicalH * dpr;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);

  if (payload.kind === 'profile') {
    renderProfileCard(ctx, logicalW, logicalH, format, payload, headshots[0] ?? null);
  } else {
    renderVsCard(ctx, logicalW, logicalH, format, payload, headshots[0] ?? null, headshots[1] ?? null);
  }

  ctx.restore();
}

/**
 * Display rows for a head-to-head: one per stat, in the order scoreVs judged them. `outcome` is
 * always the per-90 result. `winner` is the side a row highlights: the per-90 result for per-90
 * figures, and whoever has the better figure on show for season totals, so a row never
 * highlights the smaller number.
 */
function decidedLead(outcome: VsComparisonRow['outcome']): VsComparisonRow['winner'] {
  return outcome === 'A' || outcome === 'B' ? outcome : 'none';
}

function shownLead(a: number | null, b: number | null, lowerIsBetter = false): VsComparisonRow['winner'] {
  if (a === null || b === null || a === b) return 'none';
  return (lowerIsBetter ? a < b : a > b) ? 'A' : 'B';
}

/**
 * See decidedLead and shownLead for which side a row highlights.
 */
export function buildVsRows(
  playerA: Player,
  playerB: Player,
  result: VsResult,
  mode: StatMode
): VsComparisonRow[] {
  return result.rounds.map((round) => {
    const { metric } = round;
    const valA = metricValue(playerA, metric, mode);
    const valB = metricValue(playerB, metric, mode);
    const maxMag = Math.max(Math.abs(valA ?? 0), Math.abs(valB ?? 0));
    const width = (v: number | null) => (v === null || maxMag === 0 ? 0 : (Math.abs(v) / maxMag) * 100);
    return {
      metric,
      plainLabel: metricLabel(metric, mode),
      valA,
      valB,
      formattedA: formatMetric(valA, metric, mode),
      formattedB: formatMetric(valB, metric, mode),
      widthA: width(valA),
      widthB: width(valB),
      relativeGap: valA === null || valB === null || maxMag === 0 ? 0 : Math.abs(valA - valB) / maxMag,
      winner: mode === 'total' ? shownLead(valA, valB, metric.lowerIsBetter) : decidedLead(round.outcome),
      outcome: round.outcome,
    };
  });
}
