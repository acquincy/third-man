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

/** A box with its own radius on the left and on the right ends. */
function endsPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rLeft: number,
  rRight: number
) {
  const rl = Math.max(0, Math.min(rLeft, w / 2, h / 2));
  const rr = Math.max(0, Math.min(rRight, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rl, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rl);
  ctx.arcTo(x, y, x + w, y, rl);
  ctx.closePath();
}

/**
 * The bed a bar lies in, as the site's sunken tracks: darker than the panel, shaded under its
 * upper lip, a hairline round it and a trace of light under its lower lip.
 */
function drawTrack(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const r = h / 2;
  ctx.save();
  roundedPath(ctx, x, y + 1, w, h, r);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.fill();
  roundedPath(ctx, x, y, w, h, r);
  ctx.fillStyle = COLORS.sunken;
  ctx.fill();
  ctx.save();
  ctx.clip();
  const shade = ctx.createLinearGradient(0, y, 0, y + h);
  shade.addColorStop(0, 'rgba(0, 0, 0, 0.9)');
  shade.addColorStop(0.55, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = shade;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  roundedPath(ctx, x + 0.5, y + 0.5, w - 1, h - 1, r);
  ctx.strokeStyle = COLORS.lineSoft;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

/**
 * A raised matte bar, as the site's: a lit top edge, a darker lower edge and, when it leads, a
 * short shadow on the bed. The side that trails is dimmed.
 */
function drawRaisedBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  rLeft: number,
  rRight: number,
  lead = true
) {
  if (w <= 0) return;
  ctx.save();
  ctx.globalAlpha = lead ? 1 : 0.32;
  endsPath(ctx, x, y, w, h, rLeft, rRight);
  if (lead) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;
  }
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.clip();
  const body = ctx.createLinearGradient(0, y, 0, y + h);
  body.addColorStop(0, 'rgba(255, 255, 255, 0.26)');
  body.addColorStop(0.46, 'rgba(255, 255, 255, 0)');
  body.addColorStop(1, 'rgba(0, 0, 0, 0.26)');
  ctx.fillStyle = body;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.fillRect(x, y, w, 1);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  const lip = Math.max(1, h * 0.16);
  ctx.fillRect(x, y + h - lip, w, lip);
  ctx.restore();
}

/** Letter spacing in px, where the canvas supports it. */
function setTracking(ctx: CanvasRenderingContext2D, px: number) {
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${px}px`;
}

/** A kicker: the small uppercase label over a block, as `.section-kicker` on the site. */
function drawKicker(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  baseline: number,
  size: number,
  align: CanvasTextAlign,
  maxWidth = Infinity
) {
  const label = text.toUpperCase();
  ctx.save();
  ctx.textAlign = align;
  let px = size;
  for (;;) {
    ctx.font = `600 ${px}px ${SANS}`;
    setTracking(ctx, px * 0.09);
    if (px <= 8 || ctx.measureText(label).width <= maxWidth) break;
    px -= 1;
  }
  ctx.fillStyle = COLORS.muted;
  ctx.fillText(label, x, baseline);
  setTracking(ctx, 0);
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

/** A percentile as a raised bar growing from the halfway line: square at the line, round at its far end. */
function drawHalfwayBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pct: number
) {
  drawTrack(ctx, x, y, w, h);
  const inset = Math.max(1.5, h * 0.16);
  const mid = x + w / 2;
  const half = w / 2 - inset;
  const len = Math.max(pct === 50 ? 0 : h * 0.5, (Math.abs(pct - 50) / 50) * half);
  const bh = h - inset * 2;
  if (pct >= 50) drawRaisedBar(ctx, mid, y + inset, len, bh, COLORS.ink, 0, bh / 2);
  else drawRaisedBar(ctx, mid - len, y + inset, len, bh, LOSER, bh / 2, 0);
  drawHalfwayLine(ctx, mid, y - h * 0.45, y + h * 1.45);
}

/** Signature icons for the cards, as images in the card's ink (see renderCardToCanvas). */
const cardSkillIcons = new Map<string, HTMLImageElement>();
const skillIconKey = (skill: string, ink: string) => `${skill}|${ink}`;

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

  // Signature skills: a short rule, then up to three badges down the role column.
  if (card.signatures.length > 0) {
    ctx.fillStyle = tier.line;
    ctx.fillRect(colX - 4.5 * u, y + 26.4 * u, 9 * u, Math.max(1, 0.2 * u));
    card.signatures.forEach((sig, i) => {
      const cy = y + (28.8 + 3.3 + i * 8.2) * u;
      const r = 3.3 * u;
      ctx.save();
      if (sig.plus) {
        ctx.beginPath();
        ctx.arc(colX, cy, r + 0.9 * u, 0, Math.PI * 2);
        ctx.fillStyle = tier.line;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(colX, cy, r + 0.45 * u, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(colX, cy, r, 0, Math.PI * 2);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
      ctx.shadowBlur = 0.4 * u;
      ctx.shadowOffsetY = 0.3 * u;
      const badge = ctx.createLinearGradient(0, cy - r, 0, cy + r);
      badge.addColorStop(0, 'rgba(255, 255, 255, 0.36)');
      badge.addColorStop(1, 'rgba(255, 255, 255, 0.1)');
      ctx.fillStyle = badge;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = sig.plus ? tier.ink : tier.line;
      ctx.lineWidth = Math.max(1, 0.35 * u);
      ctx.stroke();
      const icon = cardSkillIcons.get(skillIconKey(sig.skill, tier.ink));
      if (icon) {
        const size = 3.8 * u;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(icon, colX - size / 2, cy - size / 2, size, size);
      }
      ctx.restore();
    });
  }

  // Name
  const nameSize = fitText(ctx, surname, 86 * u, (sz) => `800 ${sz}px ${DISPLAY}`, Math.round(10.5 * u), 10);
  ctx.textAlign = 'center';
  ctx.fillStyle = tier.ink;
  ctx.fillText(surname, x + 50 * u, y + 85.5 * u + nameSize * 0.86);

  ctx.fillStyle = tier.line;
  ctx.fillRect(...at(12, 97.5), 76 * u, Math.max(1, 0.2 * u));
  const hasFace = card.face.length > 0;
  if (hasFace) {
    // Stat row: as many columns as the card has stats, each figure kept inside its column.
    const colW = 88 / card.face.length;
    card.face.forEach((s, i) => {
      const cx = x + (6 + colW * i + colW / 2) * u;
      ctx.fillStyle = tier.ink2;
      fitText(ctx, s.label, (colW - 1) * u, (sz) => `700 ${sz}px ${SANS}`, 3.4 * u, 2.4 * u);
      ctx.fillText(s.label, cx, y + 102.6 * u);
      ctx.fillStyle = tier.ink;
      fitText(ctx, s.value, (colW - 1.6) * u, (sz) => `900 ${sz}px ${DISPLAY}`, 7.4 * u, 4 * u);
      ctx.fillText(s.value, cx, y + 110.6 * u);
    });
    ctx.fillStyle = tier.line;
    ctx.fillRect(...at(32, 114.5), 36 * u, Math.max(1, 0.2 * u));
  } else {
    // No face stats came with this card: the sample it rests on takes the band, so the foot of
    // the card is still whole. Both figures are the player's own.
    const sample = `${player.matchesPlayed} ${player.matchesPlayed === 1 ? 'game' : 'games'}  ·  ${player.minutes.toLocaleString('en-US')} min`;
    fitText(ctx, sample, 70 * u, (sz) => `700 ${sz}px ${SANS}`, 4 * u, 2.6 * u);
    ctx.fillStyle = tier.ink2;
    ctx.fillText(sample, x + 50 * u, y + 105.4 * u);
    ctx.fillStyle = tier.line;
    ctx.fillRect(...at(32, 110), 36 * u, Math.max(1, 0.2 * u));
  }

  // Base row: flag · league · crest. Without a stat row it moves up and grows a little.
  const league = compShortOf(player).toUpperCase();
  const flag = cardFlags.get(player.nationCode);
  const b = hasFace ? 1 : 1.25;
  const gap = 2.6 * u * b;
  const flagW = flag ? 5.9 * u * b : 0;
  const flagH = 4.4 * u * b;
  const crest = 5.6 * u * b;
  ctx.font = `700 ${3.2 * u * b}px ${SANS}`;
  setTracking(ctx, 0.06 * 3.2 * u * b);
  const codeW = flag ? 0 : ctx.measureText(player.nationCode).width;
  const leagueW = league ? ctx.measureText(league).width : 0;
  const crestW = clubBadgeWidth(player.squad, crest);
  const parts = [flag ? flagW : codeW, leagueW, crestW].filter((v) => v > 0);
  let cursor = x + 50 * u - (parts.reduce((a, c) => a + c, 0) + gap * (parts.length - 1)) / 2;
  const mid = y + (hasFace ? 119.8 : 117.2) * u;
  ctx.textAlign = 'left';
  ctx.fillStyle = tier.ink;
  if (flag) {
    ctx.save();
    roundedPath(ctx, cursor, mid - flagH / 2, flagW, flagH, 0.5 * u);
    ctx.clip();
    ctx.drawImage(flag, cursor, mid - flagH / 2, flagW, flagH);
    ctx.restore();
    cursor += flagW + gap;
  } else if (codeW) {
    ctx.fillText(player.nationCode, cursor, mid + 1.15 * u * b);
    cursor += codeW + gap;
  }
  if (league) {
    ctx.fillText(league, cursor, mid + 1.15 * u * b);
    cursor += leagueW + gap;
  }
  setTracking(ctx, 0);
  drawClubBadge(ctx, player.squad, cursor, mid - crest / 2, crest);
  ctx.restore();
}

/** A quiet pill, as `.chip` on the site. `right` is its right edge, `cy` its middle. */
function drawChip(ctx: CanvasRenderingContext2D, right: number, cy: number, text: string, k: number) {
  const size = 12 * k;
  const hgt = 26 * k;
  const px = 11 * k;
  ctx.save();
  ctx.font = `600 ${size}px ${SANS}`;
  const cw = ctx.measureText(text).width + px * 2;
  const x = right - cw;
  const y = cy - hgt / 2;
  roundedPath(ctx, x, y, cw, hgt, hgt / 2);
  ctx.fillStyle = COLORS.surfaceAlt;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.fillRect(x, y + 1, cw, 1);
  ctx.restore();
  roundedPath(ctx, x + 0.5, y + 0.5, cw - 1, hgt - 1, hgt / 2);
  ctx.strokeStyle = COLORS.hairline;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = SOFT;
  ctx.fillText(text, x + px, cy + size * 0.06);
  ctx.restore();
}

/** The head of every image: the brand on the left, competition and season as one chip on the right. */
function drawTopBar(
  ctx: CanvasRenderingContext2D,
  w: number,
  pad: number,
  barH: number,
  k: number,
  tag: string
) {
  const markH = 30 * k;
  const top = (barH - markH) / 2;
  drawThirdManMark(ctx, pad - 2 * k, top, markH);
  drawThirdManWordmark(ctx, pad + 32 * k, top + 6.5 * k, 19 * k, COLORS.ink);
  if (tag) drawChip(ctx, w - pad, barH / 2, tag, k);
}

/** The season, alone at the right of the top bar, in signal yellow. */
function drawSeasonMark(ctx: CanvasRenderingContext2D, right: number, cy: number, k: number) {
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  ctx.font = `800 ${24 * k}px ${DISPLAY}`;
  ctx.fillStyle = COLORS.signal;
  ctx.fillText(SEASON, right, cy + k);
  ctx.restore();
}

/** A matte panel, as `.panel` on the site: one step above the page, a hairline, a faint top light. */
function drawPanel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 10;
  roundedPath(ctx, x, y, w, h, r);
  ctx.fillStyle = COLORS.surface;
  ctx.fill();
  ctx.restore();
  ctx.save();
  // The dark line under the panel, then the hairline round it and the light along its top edge.
  roundedPath(ctx, x, y, w, h, r);
  ctx.clip();
  roundedPath(ctx, x + 0.5, y + 1.5, w - 1, h - 1, r);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = 1;
  ctx.stroke();
  roundedPath(ctx, x + 0.5, y + 0.5, w - 1, h - 1, r);
  ctx.strokeStyle = COLORS.hairline;
  ctx.stroke();
  ctx.restore();
}

/** The rows the tape prints: the page's own order, without the ones neither player has a figure for. */
function pickTapeRows(rows: VsComparisonRow[], count: number): VsComparisonRow[] {
  return rows.filter((r) => r.valA !== null || r.valB !== null).slice(0, count);
}

interface RowsLayout {
  count: number;
  rowH: number;
  headH: number;
  foot: number;
  panelH: number;
  /** Type and bar sizes follow the row height, up to a ceiling per format. */
  scale: number;
}

/** How many rows fit a panel of at most `maxH`, and how tall each is. */
function layoutRows(
  available: number,
  maxH: number,
  k: number,
  o: { cap: number; minRow: number; maxRow: number; maxScale: number; unit: number }
): RowsLayout {
  const headH = 36 * k;
  const foot = 12 * k;
  const room = maxH - headH - foot;
  const count = Math.max(0, Math.min(available, o.cap, Math.floor(room / o.minRow)));
  const rowH = count ? Math.min(o.maxRow, room / count) : 0;
  return {
    count,
    rowH,
    headH,
    foot,
    panelH: count ? headH + rowH * count + foot : 0,
    scale: Math.min(o.maxScale, rowH / o.unit),
  };
}

/** The stat icons of the rows about to be drawn, by metric id, in the poster's soft ink. */
const cardRowIcons = new Map<string, HTMLImageElement>();

/**
 * The stat rows of the VS page in a panel. Each row: the stat's icon and name centred over one bar
 * that meets in the middle, yellow for the left card and blue for the right, a figure at each end.
 * The leader's figure is larger and in ink with its bar at full strength; the other is muted and
 * its bar dimmed. The head carries what the figures are and an invitation to the full page.
 */
function drawTapePanel(
  ctx: CanvasRenderingContext2D,
  rows: VsComparisonRow[],
  x: number,
  y: number,
  w: number,
  L: RowsLayout,
  k: number,
  kicker: string
) {
  if (rows.length === 0) return;
  drawPanel(ctx, x, y, w, L.panelH, 14 * k);

  const s = L.scale;
  const inX = x + 24 * k;
  const inW = w - 48 * k;
  const headBase = y + L.headH * 0.5 + 6.5 * k;
  drawKicker(ctx, kicker, inX, headBase, 11.5 * k, 'left', inW * 0.4);
  ctx.save();
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `600 ${12.5 * k}px ${SANS}`;
  ctx.fillStyle = COLORS.signal;
  ctx.fillText('Full head to head at the link  \u2192', inX + inW, headBase);
  ctx.restore();

  const labelSize = 13.5 * s;
  let figSize = 20 * s;
  const barH = Math.max(8, 10 * s);
  const lineH = Math.max(barH, figSize * 1.05);
  const blockH = labelSize * 1.2 + 7 * s + lineH;
  // The figure columns are as wide as the widest figure, so long ones never run into the bar.
  const widest = () => {
    ctx.font = `700 ${figSize}px ${SANS}`;
    return Math.max(...rows.flatMap((r) => [ctx.measureText(r.formattedA).width, ctx.measureText(r.formattedB).width]));
  };
  let textW = widest();
  const maxFigW = inW * 0.2;
  if (textW > maxFigW) {
    figSize *= maxFigW / textW;
    textW = widest();
  }
  const figW = Math.max(34 * s, textW);
  const colGap = 14 * s;
  const barX = inX + figW + colGap;
  const barW = inW - (figW + colGap) * 2;
  const cx = barX + barW / 2;
  const inset = Math.max(1.5, barH * 0.16);
  const fh = barH - inset * 2;
  const half = barW / 2 - inset - 1;
  const iconSize = labelSize * 1.35;
  const iconGap = 8 * s;

  ctx.save();
  rows.forEach((row, i) => {
    const rowTop = y + L.headH + i * L.rowH;
    const top = rowTop + (L.rowH - blockH) / 2;
    const lineMid = top + labelSize * 1.2 + 7 * s + lineH / 2;
    const aLeads = row.winner === 'A';
    const bLeads = row.winner === 'B';

    // A hairline between rows keeps each stat to its own lane.
    ctx.fillStyle = COLORS.lineSoft;
    ctx.fillRect(inX, Math.round(rowTop), inW, 1);

    // The stat: its icon, then its name, the pair centred over the bar.
    const icon = cardRowIcons.get(row.metric.id);
    const lead = icon ? iconSize + iconGap : 0;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    fitText(ctx, row.plainLabel, barW - lead, (sz) => `600 ${sz}px ${SANS}`, labelSize, 9);
    const groupX = cx - (ctx.measureText(row.plainLabel).width + lead) / 2;
    if (icon) ctx.drawImage(icon, groupX, top + labelSize * 0.6 - iconSize / 2, iconSize, iconSize);
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(row.plainLabel, groupX + lead, top + labelSize * 0.95);

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `${aLeads ? 700 : 400} ${aLeads ? figSize : figSize * 0.86}px ${SANS}`;
    ctx.fillStyle = aLeads ? COLORS.ink : COLORS.muted;
    ctx.fillText(row.formattedA, inX, lineMid + figSize * 0.06);
    ctx.textAlign = 'right';
    ctx.font = `${bLeads ? 700 : 400} ${bLeads ? figSize : figSize * 0.86}px ${SANS}`;
    ctx.fillStyle = bLeads ? COLORS.ink : COLORS.muted;
    ctx.fillText(row.formattedB, inX + inW, lineMid + figSize * 0.06);

    const barY = lineMid - barH / 2;
    drawTrack(ctx, barX, barY, barW, barH);
    const len = (pct: number) => (pct > 0 ? Math.max(fh * 0.7, (Math.min(100, pct) / 100) * half) : 0);
    const wA = len(row.widthA);
    const wB = len(row.widthB);
    drawRaisedBar(ctx, cx - 1 - wA, barY + inset, wA, fh, COLORS.signal, fh / 2, 0, !bLeads);
    drawRaisedBar(ctx, cx + 1, barY + inset, wB, fh, COLORS.rival, 0, fh / 2, !aLeads);
  });
  ctx.restore();
}

/** The VS lockup (slanted V, bolt, chamfered S) in a 38 × 22 box, as in VsEmblemIcon. */
const VS_EMBLEM_PATHS = [
  'M2.2 4H5.2L7.5 13.5L10.4 4H13.4L8.8 18H5.8L2.2 4Z',
  'M20.4 2L18.4 9.8H21.6L16 20L17.9 11.8H14.8L20.4 2Z',
  'M26.6 4H34.5L35.6 5.3L35 8.3H32.2L32.5 6.6H27.7L27.2 9.4H33.2L34.4 10.7L33.4 16.5L31.8 18H24.3L23.2 16.7L23.8 13.6H26.6L26.3 15.4H31L31.5 12.1H25.5L24.3 10.8L25.2 5.5L26.6 4Z',
];

/**
 * The yellow VS mark, `markH` tall, centred on (cx, cy), with the site mark's glow held still: a
 * wide soft halo and a tighter one under the mark itself.
 */
function drawVsMark(ctx: CanvasRenderingContext2D, cx: number, cy: number, markH: number) {
  const scale = markH / 22;
  ctx.save();
  ctx.translate(cx - (38 * scale) / 2, cy - markH / 2);
  ctx.scale(scale, scale);
  ctx.fillStyle = COLORS.signal;
  for (const [alpha, blur] of [
    [0.4, 0.75],
    [0.75, 0.28],
  ] as const) {
    ctx.shadowColor = `rgba(245, 213, 0, ${alpha})`;
    ctx.shadowBlur = markH * blur;
    for (const d of VS_EMBLEM_PATHS) ctx.fill(new Path2D(d));
  }
  ctx.shadowColor = 'transparent';
  for (const d of VS_EMBLEM_PATHS) ctx.fill(new Path2D(d));
  ctx.restore();
}

const SEASON = '2026/27';

/** The competition a head-to-head is read in, for the chip. Two different leagues: the season alone. */
function vsCompText(a: Player, b: Player): string {
  if (a.comp === 'ucl') return 'Champions League';
  // The site's picker calls both of these "All competitions".
  if (a.comp === 'combined' || a.comp === 'all') return 'All competitions';
  return a.league && a.league === b.league ? a.league : '';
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
  const { playerA, playerB, rows, mode } = payload;
  const cardA = payload.cardA ?? cardFor(playerA);
  const cardB = payload.cardB ?? cardFor(playerB);
  const land = format === 'land';
  const story = format === 'story';
  const k = land ? 1 : 1.3;
  const pad = land ? 40 : 56;
  const barH = land ? 64 : 96;
  // Nothing is printed under the content: this is only the bottom margin.
  const footH = land ? 8 : 16;
  // What the figures in the rows are, and how much football they come from.
  const kicker = mode === 'total' ? 'Season totals' : 'Per 90';

  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, w, h);
  drawTopBar(ctx, w, pad, barH, k, '');
  drawSeasonMark(ctx, w - pad, barH / 2, k);

  const usable = rows.filter((r) => r.valA !== null || r.valB !== null).length;
  if (land) {
    // A card at each edge; between them the VS mark over the rows.
    const top = barH + 12;
    const bottom = h - footH - 24;
    const cardW = 310;
    const cardH = cardW * 1.4;
    const cardY = top + (bottom - top - cardH) / 2 - 6;
    const colX = pad + cardW + 30;
    const colW = w - colX * 2;
    const markH = 48;
    const markGap = 22;
    const L = layoutRows(usable, bottom - top - markH - markGap - 8, k, {
      cap: 7,
      minRow: 46,
      maxRow: 58,
      maxScale: 1.1,
      unit: 50,
    });
    const blockH = markH + (L.count ? markGap + L.panelH : 0);
    const blockY = top + 8 + (bottom - top - 8 - blockH) / 2;
    // The panel first, so the cards' shadows fall on it and not the other way round.
    drawTapePanel(ctx, pickTapeRows(rows, L.count), colX, blockY + markH + markGap, colW, L, k, kicker);
    drawSeasonCard(ctx, cardA, headshotA, pad, cardY, cardW, COLORS.bg);
    drawSeasonCard(ctx, cardB, headshotB, w - pad - cardW, cardY, cardW, COLORS.bg);
    drawVsMark(ctx, w / 2, L.count ? blockY + markH / 2 : cardY + cardH * 0.46, markH);
  } else {
    // The two cards side by side with the VS mark in the gap, the rows filling the rest.
    const gap = story ? 108 : 120;
    const cardW = (w - pad * 2 - gap) / 2;
    const cardH = cardW * 1.4;
    const top = barH + (story ? 30 : 14);
    const bottom = h - footH - (story ? 44 : 28);
    const vGap = story ? 60 : 40;
    const L = layoutRows(usable, bottom - top - cardH - vGap, k, {
      cap: story ? 12 : 8,
      minRow: story ? 72 : 56,
      maxRow: story ? 116 : 70,
      maxScale: story ? 1.75 : 1.4,
      unit: story ? 56 : 52,
    });
    const total = cardH + (L.count ? vGap + L.panelH : 0);
    const cardY = top + Math.max(0, (bottom - top - total) / 2);
    drawTapePanel(ctx, pickTapeRows(rows, L.count), pad, cardY + cardH + vGap, w - pad * 2, L, k, kicker);
    drawSeasonCard(ctx, cardA, headshotA, pad, cardY, cardW, COLORS.bg);
    drawSeasonCard(ctx, cardB, headshotB, pad + cardW + gap, cardY, cardW, COLORS.bg);
    drawVsMark(ctx, w / 2, cardY + cardH * 0.46, story ? 50 : 54);
  }

}

/** Strength rows: stat, raised bar from the halfway line, per-90 value, percentile. */
function drawStandings(
  ctx: CanvasRenderingContext2D,
  stats: SeasonCard['strengths'],
  x: number,
  y: number,
  w: number,
  rowH: number,
  s: number
) {
  ctx.save();
  ctx.textBaseline = 'middle';
  const pctSize = 17 * s;
  const valSize = 14 * s;
  ctx.font = `600 ${pctSize}px ${SANS}`;
  const pctW = ctx.measureText('100').width;
  ctx.font = `400 ${valSize}px ${SANS}`;
  const valW = Math.max(...stats.map((st) => ctx.measureText(st.value).width));
  const labelW = w * 0.36;
  const gap = 16 * s;
  const barH = Math.max(8, 10 * s);
  const barX = x + labelW + gap;
  const barW = w - labelW - gap * 3 - valW - pctW;
  stats.forEach((stat, i) => {
    const mid = y + i * rowH + rowH / 2;
    ctx.textAlign = 'left';
    fitText(ctx, stat.label, labelW, (sz) => `500 ${sz}px ${SANS}`, Math.round(15 * s), 10);
    ctx.fillStyle = SOFT;
    ctx.fillText(stat.label, x, mid + 1);

    ctx.textAlign = 'right';
    ctx.font = `600 ${pctSize}px ${SANS}`;
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(String(stat.pct ?? '–'), x + w, mid + 1);
    ctx.font = `400 ${valSize}px ${SANS}`;
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(stat.value, x + w - pctW - gap, mid + 1);

    if (stat.pct !== null && barW > 30) drawHalfwayBar(ctx, barX, mid - barH / 2, barW, barH, stat.pct);
  });
  ctx.restore();
}

function renderProfileCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  format: PosterFormat,
  payload: ProfileCardPayload,
  headshot: HTMLImageElement | null
) {
  const { profile, headlineStats } = payload;
  const { player, peerLabel } = profile;
  const card = payload.card ?? cardFor(player);
  const land = format === 'land';
  const story = format === 'story';
  const k = land ? 1 : 1.3;
  const pad = land ? 40 : 56;
  const barH = land ? 64 : 96;
  // Nothing is printed under the content: this is only the bottom margin.
  const footH = land ? 8 : 16;
  const tiles = (headlineStats ?? []).slice(0, 3);
  const peers = card.peerLabel || peerLabel;

  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, w, h);
  drawTopBar(ctx, w, pad, barH, k, '');
  drawSeasonMark(ctx, w - pad, barH / 2, k);

  /** The headline figures in a panel: a kicker over each figure, up to three. */
  const drawTiles = (x: number, top: number, width: number, height: number, figSize: number) => {
    if (tiles.length === 0) return;
    drawPanel(ctx, x, top, width, height, 14 * k);
    const colW = width / tiles.length;
    const kickSize = 11.5 * k;
    const block = kickSize + 10 * k + figSize * 0.74;
    const kickBase = top + (height - block) / 2 + kickSize * 0.85;
    tiles.forEach((tile, i) => {
      const cx = x + i * colW + colW / 2;
      if (i > 0) {
        ctx.fillStyle = COLORS.lineSoft;
        ctx.fillRect(Math.round(x + i * colW), top + height * 0.24, 1, height * 0.52);
      }
      drawKicker(ctx, tile.label, cx, kickBase, kickSize, 'center', colW - 24 * k);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      fitText(ctx, tile.value, colW - 28 * k, (sz) => `600 ${sz}px ${SANS}`, Math.round(figSize), 14);
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(tile.value, cx, kickBase + 10 * k + figSize * 0.74);
    });
  };

  /** Strengths in a panel at `top`, laid out by layoutRows. */
  const drawStrengths = (x: number, top: number, width: number, L: RowsLayout) => {
    if (L.count === 0) return;
    drawPanel(ctx, x, top, width, L.panelH, 14 * k);
    drawKicker(ctx, 'Strengths', x + 20 * k, top + L.headH * 0.5 + 6.5 * k, 11.5 * k, 'left');
    drawKicker(ctx, 'Percentile', x + width - 20 * k, top + L.headH * 0.5 + 6.5 * k, 11.5 * k, 'right');
    drawStandings(ctx, card.strengths.slice(0, L.count), x + 20 * k, top + L.headH, width - 40 * k, L.rowH, L.scale);
  };

  if (land) {
    // The card on the left; name, headline figures and strengths beside it
    const top = barH + 12;
    const bottom = h - footH - 24;
    const cardW = 356;
    const cardH = cardW * 1.4;
    const cardY = top + (bottom - top - cardH) / 2 - 6;
    const x = pad + cardW + 46;
    const width = w - x - pad;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const name = player.name.toUpperCase();
    const nameSize = fitText(ctx, name, width, (sz) => `800 ${sz}px ${DISPLAY}`, 64, 30);
    const nameH = nameSize * 0.74;
    const sub = [`${RARITY_LABEL[card.rarity]} card`, card.archetype, formatShortClubName(player.squad)]
      .filter(Boolean)
      .join('  ·  ');
    const headBlock = nameH + 28;
    const tilesH = tiles.length ? 92 : 0;
    const gapY = 18;
    const L = layoutRows(card.strengths.length, bottom - top - 8 - headBlock - gapY - (tilesH ? tilesH + gapY : 0), k, {
      cap: 5,
      minRow: 38,
      maxRow: 52,
      maxScale: 1.1,
      unit: 44,
    });
    const total = headBlock + (tilesH ? gapY + tilesH : 0) + (L.count ? gapY + L.panelH : 0);
    let y = top + 8 + Math.max(0, (bottom - top - 8 - total) / 2);
    ctx.font = `800 ${nameSize}px ${DISPLAY}`;
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(name, x, y + nameH);
    fitText(ctx, sub, width, (sz) => `500 ${sz}px ${SANS}`, 15, 10);
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(sub, x, y + nameH + 24);
    y += headBlock + gapY;
    if (tilesH) {
      drawTiles(x, y, width, tilesH, 32);
      y += tilesH + gapY;
    }
    drawStrengths(x, y, width, L);
    drawSeasonCard(ctx, card, headshot, pad, cardY, cardW, COLORS.bg);
  } else {
    // The card on top; headline figures and strengths under it
    const top = barH + (story ? 30 : 10);
    const bottom = h - footH - (story ? 44 : 30);
    let cardW = story ? 610 : 452;
    let cardH = cardW * 1.4;
    const width = w - pad * 2;
    const vGap = story ? 56 : 40;
    const gapY = story ? 28 : 22;
    const tilesH = tiles.length ? (story ? 156 : 116) : 0;
    const L = layoutRows(card.strengths.length, bottom - top - cardH - vGap - (tilesH ? tilesH + gapY : 0), k, {
      cap: story ? 6 : 5,
      minRow: story ? 70 : 48,
      maxRow: story ? 108 : 64,
      maxScale: story ? 1.75 : 1.35,
      unit: story ? 56 : 44,
    });
    const below = tilesH + (tilesH && L.count ? gapY : 0) + L.panelH;
    // Few rows leave room: the card takes it, up to a width that still leaves it margins.
    const spare = bottom - top - cardH - (below ? vGap + below : 0);
    if (spare > 0) {
      cardW = Math.min(story ? 720 : 560, cardW + spare / 1.4);
      cardH = cardW * 1.4;
    }
    const total = cardH + (below ? vGap + below : 0);
    const cardY = top + Math.max(0, (bottom - top - total) / 2);
    let y = cardY + cardH + vGap;
    if (tilesH) {
      drawTiles(pad, y, width, tilesH, story ? 56 : 42);
      y += tilesH + gapY;
    }
    drawStrengths(pad, y, width, L);
    drawSeasonCard(ctx, card, headshot, (w - cardW) / 2, cardY, cardW, COLORS.bg);
  }
}

/**
 * The signature icons of the cards about to be drawn, turned into images in each card's ink. They
 * are the site's own icons (components/icons), rendered to SVG; a card whose icon fails to load
 * still gets its badge, without the glyph.
 */
async function loadSkillIcons(cards: SeasonCard[]): Promise<void> {
  cardSkillIcons.clear();
  const wanted = cards.flatMap((card) => card.signatures.map((sig) => ({ skill: sig.skill, ink: TIER[card.rarity].ink })));
  if (wanted.length === 0 || typeof document === 'undefined') return;
  try {
    const [{ createElement }, { renderToStaticMarkup }, { skillIcons }] = await Promise.all([
      import('react'),
      import('react-dom/server'),
      import('../components/icons/maps'),
    ]);
    await Promise.all(
      wanted.map(async ({ skill, ink }) => {
        const key = skillIconKey(skill, ink);
        const Icon = skillIcons[skill];
        if (!Icon || cardSkillIcons.has(key)) return;
        const svg = renderToStaticMarkup(createElement(Icon, { size: 96, strokeWidth: 2.4 })).replace(/currentColor/g, ink);
        const img = new Image();
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        await img.decode();
        if (img.naturalWidth > 0) cardSkillIcons.set(key, img);
      })
    );
  } catch {
    // The badges are drawn without their glyphs.
  }
}

/** The icon of each head-to-head row, by metric id: the site's own row icons in the poster's soft ink. */
async function loadRowIcons(rows: VsComparisonRow[]): Promise<void> {
  cardRowIcons.clear();
  if (rows.length === 0 || typeof document === 'undefined') return;
  try {
    const [{ createElement }, { renderToStaticMarkup }, { rowIcons }] = await Promise.all([
      import('react'),
      import('react-dom/server'),
      import('../components/icons/maps'),
    ]);
    await Promise.all(
      rows.map(async (row) => {
        const id = row.metric.id;
        const Icon = rowIcons[id];
        if (!Icon || cardRowIcons.has(id)) return;
        const svg = renderToStaticMarkup(createElement(Icon, { size: 96, strokeWidth: 2 })).replace(/currentColor/g, SOFT);
        const img = new Image();
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        await img.decode();
        if (img.naturalWidth > 0) cardRowIcons.set(id, img);
      })
    );
  } catch {
    // The rows are drawn without their icons.
  }
}

export async function renderCardToCanvas(
  canvas: HTMLCanvasElement,
  payload: ExportCardPayload,
  aspect: CardAspectRatio = '9:16'
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.load) {
    // Canvas text silently falls back if a face was never used in the DOM,
    // so request every weight the card draws with.
    await Promise.all(
      [
        `900 48px ${DISPLAY}`,
        `800 48px ${DISPLAY}`,
        `400 14px ${SANS}`,
        `500 14px ${SANS}`,
        `600 14px ${SANS}`,
        `700 14px ${SANS}`,
      ].map(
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

  await loadSkillIcons(
    payload.kind === 'profile'
      ? [payload.card ?? cardFor(payload.profile.player)]
      : [payload.cardA ?? cardFor(payload.playerA), payload.cardB ?? cardFor(payload.playerB)]
  );

  await loadRowIcons(payload.kind === 'vs' ? payload.rows : []);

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
