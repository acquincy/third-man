import type {
  MetricDefinition,
  PercentileProfile,
  Player,
  StatMode,
} from '../types/player';
import { getClubColors } from './clubColors';
import {
  buildClaim,
  posterField,
  posterFields,
  resultHeadline,
  type PlayerClaim,
  type PosterField,
} from './poster';
import { formatShortClubName } from './csvAdapter';
import { getClubLogoUrl } from './clubLogos';
import { measureCrestBounds } from './crestBounds';
import { loadHeadshotImage } from './headshots';
import { formatMetricValue, getMetricValue } from './statsEngine';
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
  /** The player's best ranking as a headline; computed from the profile when omitted. */
  claim?: PlayerClaim | null;
  /** Page address printed on the card, without the scheme. */
  linkText?: string;
}

export interface VsRadarAxis {
  label: string;
  pctA: number | null;
  pctB: number | null;
}

export interface VsComparisonRow {
  metric: MetricDefinition;
  plainLabel: string;
  valA: number | null;
  valB: number | null;
  formattedA: string;
  formattedB: string;
  widthA: number;
  widthB: number;
  relativeGap: number;
  winner: 'A' | 'B' | 'none';
}

export interface VsCardPayload {
  kind: 'vs';
  playerA: Player;
  playerB: Player;
  rows: VsComparisonRow[];
  radarAxes?: VsRadarAxis[];
  mode: StatMode;
  minMinutes: number;
  customHeadline?: string;
  showGridTexture?: boolean;
  /** Page address printed on the card, without the scheme. */
  linkText?: string;
}

export type ExportCardPayload = ProfileCardPayload | VsCardPayload;

const COLORS = {
  bg: '#0C0C0D',
  surface: '#141415',
  surfaceAlt: '#1C1C1E',
  hairline: 'rgba(237, 237, 237, 0.1)',
  hairlineStrong: 'rgba(237, 237, 237, 0.16)',
  ink: '#EDEDED',
  muted: '#9898A0',
  dim: '#5A5A62',
  signal: '#F5D500',
  low: '#E5484D',
  barMuted: '#52525B',
  track: 'rgba(237, 237, 237, 0.07)',
  rival: '#5AB8FF',
  halfway: 'rgba(237, 237, 237, 0.42)',
};

const DISPLAY = '"Barlow Condensed", "Arial Narrow", sans-serif';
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

const LOSER = '#86868E';
const SOFT = '#C8C8CE';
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
  ctx.strokeStyle = 'rgba(237, 237, 237, 0.4)';
  ctx.lineWidth = 1;
  ctx.stroke(shield);
  ctx.restore();
}

/* ------------------------------------------------------------------
   Poster cards. One object, three formats: club colour fields, cut-out
   players, black name plates, one loud line and the page address.
   ------------------------------------------------------------------ */

type PosterFormat = 'land' | 'port' | 'story';

interface Pt {
  x: number;
  y: number;
}

function polygon(ctx: CanvasRenderingContext2D, pts: Pt[]) {
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
}

/** Flat colour field with the club's other colour as a thin leading edge. */
function drawField(ctx: CanvasRenderingContext2D, pts: Pt[], field: PosterField) {
  polygon(ctx, pts);
  ctx.fillStyle = field.fill;
  ctx.fill();
}

/**
 * Cut-out player standing on `bottom`, centred on `cx`, clipped to `clip`.
 * Falls back to large initials in the field's ink.
 */
function drawCutout(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  player: Player,
  cx: number,
  bottom: number,
  height: number,
  clip: Pt[],
  ink: string
) {
  ctx.save();
  polygon(ctx, clip);
  ctx.clip();
  // FotMob photos are square head-and-shoulders crops, not full cut-outs;
  // drawn at full height they read as a giant face.
  if (img && img.naturalWidth > 0 && img.naturalWidth / img.naturalHeight > 0.85) height *= 0.7;
  // Club crest in its own colours behind the player; the head covers its lower half.
  const crest = cardLogos.get(player.squad);
  if (crest && crest.naturalWidth > 0) {
    const size = height * 1.25;
    // Zoom past the file's own padding so every crest's badge is the same size.
    const b = measureCrestBounds(crest);
    const k = size / Math.max(b.w, b.h);
    const cw = k; // the logo is fitted into a unit square, then scaled by k
    const ch = k;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    const midY = bottom - height * 0.72;
    const nw = crest.naturalWidth;
    const nh = crest.naturalHeight;
    const fit = Math.min(cw / nw, ch / nh);
    const dw = nw * fit;
    const dh = nh * fit;
    // Place the fitted unit square so the visible badge centre lands on (cx, midY).
    const sqX = cx - (b.x + b.w / 2) * cw;
    const sqY = midY - (b.y + b.h / 2) * ch;
    ctx.drawImage(crest, sqX + (cw - dw) / 2, sqY + (ch - dh) / 2, dw, dh);
    ctx.restore();
  }
  if (img && img.naturalWidth > 0) {
    const scale = height / img.naturalHeight;
    const iw = img.naturalWidth * scale;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, cx - iw / 2, bottom - height, iw, height);
  } else {
    const initials =
      ((player.firstName.trim()[0] ?? '') + (player.lastName.trim()[0] ?? '')).toUpperCase() || '?';
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.font = `700 ${Math.round(height * 0.62)}px ${DISPLAY}`;
    ctx.fillText(initials, cx, bottom - height * 0.2);
  }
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

/** Black plate at the foot of a field: first name, surname, club. */
function drawNamePlate(
  ctx: CanvasRenderingContext2D,
  player: Player,
  x: number,
  bottom: number,
  width: number,
  k: number,
  align: 'left' | 'right',
  nameSize: number
) {
  const edge = align === 'left' ? x : x + width;
  const dir = align === 'left' ? 1 : -1;
  ctx.textAlign = align;
  const surname = player.lastName.toUpperCase();
  fitText(ctx, surname, width, (sz) => `700 ${sz}px ${DISPLAY}`, Math.round(nameSize), 24);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(surname, edge, bottom - 40 * k);

  const badgeH = 17 * k;
  const badgeW = clubBadgeWidth(player.squad, badgeH);
  const metaY = bottom - 15 * k;
  drawClubBadge(ctx, player.squad, align === 'left' ? edge : edge - badgeW, metaY - badgeH * 0.82, badgeH);
  ctx.textAlign = align;
  ctx.font = `500 ${13 * k}px ${SANS}`;
  ctx.fillStyle = SOFT;
  const meta = formatShortClubName(player.squad);
  ctx.fillText(meta, edge + dir * (badgeW + 7 * k), metaY);
}

/** The stats people argue about first, then the widest gaps. */
function pickTapeRows(rows: VsComparisonRow[], count: number, bothGK: boolean): VsComparisonRow[] {
  const headlineIds = bothGK ? ['saves', 'cleanSheets'] : ['goals', 'assists'];
  const byGap = [...rows].sort((a, b) => {
    if (b.relativeGap !== a.relativeGap) return b.relativeGap - a.relativeGap;
    const maxB = Math.max(Math.abs(b.valB ?? 0), Math.abs(b.valA ?? 0));
    const maxA = Math.max(Math.abs(a.valB ?? 0), Math.abs(a.valA ?? 0));
    return maxB - maxA;
  });
  const picked: VsComparisonRow[] = [];
  for (const id of headlineIds) {
    const hit = rows.find((r) => r.metric.id === id);
    if (hit && (hit.valA !== null || hit.valB !== null)) picked.push(hit);
  }
  // Discipline and oddities only fill a slot when nothing else is left.
  const lowInterest = new Set([
    'yellowCards',
    'secondYellowCards',
    'redCards',
    'foulsCommitted',
    'offsides',
    'ownGoals',
    'pkAtt',
    'pkGoals',
  ]);
  for (const pass of [false, true]) {
    for (const r of byGap) {
      if (picked.length >= count) break;
      if (picked.includes(r)) continue;
      if (!pass && lowInterest.has(r.metric.id)) continue;
      picked.push(r);
    }
  }
  return picked;
}

/** Tale of the tape: value, bar, label, bar, value. Bars carry each side's club colour. */
function drawTape(
  ctx: CanvasRenderingContext2D,
  rows: VsComparisonRow[],
  x: number,
  y: number,
  w: number,
  h: number,
  k: number,
  colorA: string,
  colorB: string,
  compact: boolean
) {
  if (rows.length === 0) return;
  const rowH = h / rows.length;
  let valSize = Math.min((compact ? 30 : 40) * k, rowH * 0.74);
  const labelSize = (compact ? 13 : 15) * k;
  const labelW = (compact ? 150 : 250) * k;
  // The value column is as wide as the widest figure, so long ones such as
  // "+0.81" or "16.7%" never run into the bars. Very long figures shrink.
  const widest = () => {
    ctx.font = `700 ${valSize}px ${DISPLAY}`;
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
      ctx.fillStyle = 'rgba(237, 237, 237, 0.07)';
      ctx.fillRect(x, Math.round(mid - rowH / 2), w, 1);
    }
    ctx.font = `700 ${valSize}px ${DISPLAY}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = bWins ? LOSER : COLORS.ink;
    ctx.fillText(row.formattedA, x, mid + valSize * 0.35);
    ctx.textAlign = 'right';
    ctx.fillStyle = aWins ? LOSER : COLORS.ink;
    ctx.fillText(row.formattedB, x + w, mid + valSize * 0.35);

    ctx.textAlign = 'center';
    fitText(ctx, row.plainLabel, labelW - 14 * k, (sz) => `500 ${sz}px ${SANS}`, labelSize, 9);
    ctx.fillStyle = SOFT;
    ctx.fillText(row.plainLabel, cx, mid + labelSize * 0.36);

    const barY = mid - barH / 2;
    drawBar(ctx, leftStart, barY, maxBar, barH, COLORS.track);
    drawBar(ctx, rightStart, barY, maxBar, barH, COLORS.track);
    const wA = row.widthA > 0 ? Math.max(3, (row.widthA / 100) * maxBar) : 0;
    const wB = row.widthB > 0 ? Math.max(3, (row.widthB / 100) * maxBar) : 0;
    drawBar(ctx, leftEnd - wA, barY, wA, barH, colorA, bWins ? 0.35 : 1);
    drawBar(ctx, rightStart, barY, wB, barH, colorB, aWins ? 0.35 : 1);
  });
}

/**
 * The scoreline: one number on each club field, either
 * side of the seam, leaning with it. The seam is the divider, and each number
 * takes the colour that reads on its own field.
 */
function drawSeamScore(
  ctx: CanvasRenderingContext2D,
  winsA: number,
  winsB: number,
  seamX: number,
  baseline: number,
  size: number,
  lean: number,
  inkA: string,
  inkB: string,
  fillA: string,
  fillB: string
) {
  const gap = size * 0.2;
  ctx.save();
  // Shear about the middle of the digits so they run parallel to the seam.
  ctx.transform(1, 0, -lean, 1, lean * (baseline - size * 0.36), 0);
  ctx.font = `800 ${size}px ${DISPLAY}`;
  // A rim in the field's own colour keeps each digit clear of a crest behind it.
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.11;
  ctx.textAlign = 'right';
  ctx.strokeStyle = fillA;
  ctx.strokeText(String(winsA), seamX - gap, baseline);
  ctx.fillStyle = inkA;
  ctx.fillText(String(winsA), seamX - gap, baseline);
  ctx.textAlign = 'left';
  ctx.strokeStyle = fillB;
  ctx.strokeText(String(winsB), seamX + gap, baseline);
  ctx.fillStyle = inkB;
  ctx.fillText(String(winsB), seamX + gap, baseline);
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
  const land = format === 'land';
  const k = land ? 1 : 1.3;
  const pad = land ? 40 : 56;
  const barH = land ? 60 : 96;
  const footH = land ? 54 : 84;
  const modeLabel = mode === 'per90' ? 'Per 90 minutes' : 'Season totals';

  let winsA = 0;
  let winsB = 0;
  for (const r of rows) {
    if (r.winner === 'A') winsA += 1;
    else if (r.winner === 'B') winsB += 1;
  }
  const result = resultHeadline(playerA.lastName, playerB.lastName, winsA, winsB, rows.length);
  const [fieldA, fieldB] = posterFields(playerA.squad, playerB.squad);
  const bothGK = playerA.roleGroup === 'GK' && playerB.roleGroup === 'GK';
  // Bars need to read on black, so a near-black field lends its edge colour instead.
  const barA = fieldA.fill === '#2A2A2E' ? fieldA.edge : fieldA.fill;
  const barB = fieldB.fill === '#2A2A2E' ? fieldB.edge : fieldB.fill;

  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, w, h);
  drawTopBar(ctx, w, pad, barH, k, 'Head to head  ·  2026/27');

  if (land) {
    const y0 = barH;
    const y1 = h - footH;
    const sw = 330;
    const slant = 26;
    const plateH = 92;
    const left: Pt[] = [
      { x: 0, y: y0 },
      { x: sw + slant, y: y0 },
      { x: sw - slant, y: y1 },
      { x: 0, y: y1 },
    ];
    const right: Pt[] = [
      { x: w - sw + slant, y: y0 },
      { x: w, y: y0 },
      { x: w, y: y1 },
      { x: w - sw - slant, y: y1 },
    ];
    // The two fields also run across the top and meet at a seam, so the score
    // sits on club colour here exactly as it does on the page.
    const bandH = 150;
    const bandLean = 13;
    drawField(
      ctx,
      [
        { x: 0, y: y0 },
        { x: w / 2 + bandLean, y: y0 },
        { x: w / 2 - bandLean, y: y0 + bandH },
        { x: 0, y: y0 + bandH },
      ],
      fieldA
    );
    drawField(
      ctx,
      [
        { x: w / 2 + bandLean, y: y0 },
        { x: w, y: y0 },
        { x: w, y: y0 + bandH },
        { x: w / 2 - bandLean, y: y0 + bandH },
      ],
      fieldB
    );
    drawField(ctx, left, fieldA);
    drawField(ctx, right, fieldB);
    const cutH = 400;
    drawCutout(ctx, headshotA, playerA, sw / 2 - 6, y1 - plateH + 34, cutH, left, fieldA.ink);
    drawCutout(ctx, headshotB, playerB, w - sw / 2 + 6, y1 - plateH + 34, cutH, right, fieldB.ink);

    // Name plates, clipped to their fields
    for (const side of ['A', 'B'] as const) {
      const isA = side === 'A';
      ctx.save();
      polygon(ctx, isA ? left : right);
      ctx.clip();
      ctx.fillStyle = COLORS.bg;
      ctx.fillRect(isA ? 0 : w - sw - slant, y1 - plateH, sw + slant, plateH);
      ctx.restore();
      drawNamePlate(
        ctx,
        isA ? playerA : playerB,
        isA ? 24 : w - sw + 30,
        y1,
        sw - 54,
        1,
        isA ? 'left' : 'right',
        52
      );
    }

    const cx = w / 2;
    const colX = sw + slant + 34;
    const colW = w - colX * 2;
    const scoreSize = 128;
    drawSeamScore(
      ctx,
      winsA,
      winsB,
      cx,
      y0 + bandH / 2 + scoreSize * 0.36,
      scoreSize,
      (2 * bandLean) / bandH,
      fieldA.ink,
      fieldB.ink,
      fieldA.fill,
      fieldB.fill
    );

    ctx.textAlign = 'center';
    const head = result.headline.toUpperCase();
    fitText(ctx, head, colW, (sz) => `700 ${sz}px ${DISPLAY}`, 44, 22);
    ctx.fillStyle = COLORS.signal;
    ctx.fillText(head, cx, y0 + bandH + 50);
    ctx.font = `500 13px ${SANS}`;
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(`${result.detail}  ·  ${modeLabel}`, cx, y0 + bandH + 74);

    drawTape(ctx, pickTapeRows(rows, 5, bothGK), colX, y0 + bandH + 92, colW, y1 - 12 - (y0 + bandH + 92), 1, barA, barB, true);
  } else {
    const y0 = barH;
    const heroH = format === 'story' ? 720 : 500;
    const y1 = y0 + heroH;
    const slant = 44;
    const plateH = 124;
    const left: Pt[] = [
      { x: 0, y: y0 },
      { x: w / 2 + slant, y: y0 },
      { x: w / 2 - slant, y: y1 },
      { x: 0, y: y1 },
    ];
    const right: Pt[] = [
      { x: w / 2 + slant, y: y0 },
      { x: w, y: y0 },
      { x: w, y: y1 },
      { x: w / 2 - slant, y: y1 },
    ];
    drawField(ctx, left, fieldA);
    drawField(ctx, right, fieldB);
    const cutH = Math.min(heroH - plateH + 40 - 18, 600);
    drawCutout(ctx, headshotA, playerA, w * 0.235, y1 - plateH + 40, cutH, left, fieldA.ink);
    drawCutout(ctx, headshotB, playerB, w * 0.765, y1 - plateH + 40, cutH, right, fieldB.ink);

    // One black band across the foot of both fields
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, y1 - plateH, w, plateH + 1);

    const sideW = w / 2 - pad - 30;
    drawNamePlate(ctx, playerA, pad, y1 - 6, sideW, k, 'left', 78);
    drawNamePlate(ctx, playerB, w - pad - sideW, y1 - 6, sideW, k, 'right', 78);

    // The score sits on the fields, split by the seam between them
    const scoreSize = format === 'story' ? 220 : 168;
    const scoreBase = y0 + (heroH - plateH) * 0.42 + scoreSize * 0.36;
    const scoreMid = scoreBase - scoreSize * 0.36;
    const seamX = w / 2 + slant * (1 - (2 * (scoreMid - y0)) / heroH);
    drawSeamScore(ctx, winsA, winsB, seamX, scoreBase, scoreSize, (2 * slant) / heroH, fieldA.ink, fieldB.ink, fieldA.fill, fieldB.fill);

    const head = result.headline.toUpperCase();
    const headSize = fitText(ctx, head, w - pad * 2, (sz) => `700 ${sz}px ${DISPLAY}`, 104, 44);
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.signal;
    const headY = y1 + 44 + headSize * 0.8;
    ctx.fillText(head, w / 2, headY);
    ctx.font = `500 ${15 * k}px ${SANS}`;
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(`${result.detail}  ·  ${modeLabel}`, w / 2, headY + 40);

    const tapeTop = headY + 76;
    const tapeBottom = h - footH - 20;
    const count = Math.max(3, Math.min(format === 'story' ? 9 : 6, Math.floor((tapeBottom - tapeTop) / 62)));
    drawTape(ctx, pickTapeRows(rows, count, bothGK), pad, tapeTop, w - pad * 2, tapeBottom - tapeTop, k, barA, barB, false);
  }

  drawFooter(ctx, w, h, pad, footH, k, linkText, 'Who you got?');
}

function renderProfileCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  format: PosterFormat,
  payload: ProfileCardPayload,
  headshot: HTMLImageElement | null
) {
  const { profile, headlineStats, radarAxes, linkText } = payload;
  const { player, evaluations, peerCount, roleGroup } = profile;
  const land = format === 'land';
  const k = land ? 1 : 1.3;
  const pad = land ? 40 : 56;
  const barH = land ? 60 : 96;
  const footH = land ? 54 : 84;
  const field = posterField(player.squad);

  const defaultThird =
    roleGroup === 'GK'
      ? { label: 'Saves', value: String(player.metrics['Saves'] ?? 0) }
      : roleGroup === 'DEF' || roleGroup === 'MID'
        ? {
            label: 'Tackles + interceptions',
            value: String((player.metrics['TklW'] ?? 0) + (player.metrics['Int'] ?? 0)),
          }
        : { label: 'Shots', value: String(player.metrics['Sh'] ?? 0) };
  const tiles = (
    headlineStats ?? [
      { label: 'Goals', value: String(player.metrics['Gls'] ?? 0) },
      { label: 'Assists', value: String(player.metrics['Ast'] ?? 0) },
      defaultThird,
    ]
  ).slice(0, 3);

  const ranked: Array<{ label: string; pct: number; value: string }> = (
    radarAxes && radarAxes.length >= 3
      ? radarAxes.map((a) => ({ label: a.label, pct: a.pct, value: a.value }))
      : evaluations.map((e) => ({ label: e.metric.label, pct: e.percentile, value: e.formattedValue }))
  )
    .filter((a): a is { label: string; pct: number; value: string } => a.pct !== null)
    .sort((a, b) => b.pct - a.pct);

  const claim = payload.claim ?? buildClaim(evaluations, roleGroup);
  const kicker = (claim ? claim.kicker : `${tiles[0]?.value ?? ''} ${tiles[0]?.label ?? ''}`).toUpperCase();
  const claimLine = claim
    ? claim.line
    : `in ${player.minutes.toLocaleString('en-US')} minutes for ${formatShortClubName(player.squad)}`;
  const metaLine = [
    formatShortClubName(player.squad),
    player.league,
    player.rawPos || roleGroup,
    player.age ? `Age ${player.age}` : null,
    player.nationCode,
  ]
    .filter((t): t is string => Boolean(t))
    .join('  ·  ');

  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, w, h);
  drawTopBar(ctx, w, pad, barH, k, 'Player profile  ·  2026/27');

  const tierFill = (pct: number) =>
    pct >= 90 ? COLORS.signal : pct >= 50 ? SOFT : pct > 10 ? COLORS.barMuted : COLORS.low;

  const drawFigures = (x: number, y: number, fw: number, fh: number, valueSize: number) => {
    ctx.fillStyle = COLORS.hairline;
    ctx.fillRect(x, Math.round(y), fw, 1);
    ctx.fillRect(x, Math.round(y + fh), fw, 1);
    const tw = fw / Math.max(tiles.length, 1);
    tiles.forEach((tile, i) => {
      const tx = x + i * tw;
      if (i > 0) ctx.fillRect(Math.round(tx), y + 12 * k, 1, fh - 24 * k);
      const inset = i === 0 ? 0 : 20 * k;
      ctx.textAlign = 'left';
      ctx.font = `500 ${12.5 * k}px ${SANS}`;
      ctx.fillStyle = COLORS.muted;
      ctx.fillText(tile.label, tx + inset, y + 28 * k);
      ctx.font = `700 ${valueSize}px ${DISPLAY}`;
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(tile.value, tx + inset, y + fh - 16 * k);
      ctx.fillStyle = COLORS.hairline;
    });
  };

  const drawRanks = (x: number, y: number, rw: number, rh: number, count: number) => {
    const rows = ranked.slice(0, count);
    if (rows.length === 0) return;
    ctx.textAlign = 'left';
    ctx.font = `600 ${15 * k}px ${SANS}`;
    ctx.fillStyle = COLORS.ink;
    ctx.fillText('Best rankings', x, y + 16 * k);
    ctx.textAlign = 'right';
    ctx.font = `500 ${12 * k}px ${SANS}`;
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(`Dashed line = median of ${peerCount} ${roleGroup} peers`, x + rw, y + 16 * k);

    const top = y + 30 * k;
    const rowH = (rh - 30 * k) / rows.length;
    const labelW = (land ? 190 : 250) * k;
    const pctW = 56 * k;
    const barX = x + labelW;
    const barW = rw - labelW - pctW;
    const bH = Math.max(8, Math.min(12 * k, rowH * 0.26));
    rows.forEach((row, i) => {
      const mid = top + i * rowH + rowH / 2;
      ctx.textAlign = 'left';
      fitText(ctx, row.label, labelW - 12 * k, (sz) => `500 ${sz}px ${SANS}`, Math.round(14 * k), 10);
      ctx.fillStyle = SOFT;
      ctx.fillText(row.label, x, mid + 5 * k);
      drawBar(ctx, barX, mid - bH / 2, barW, bH, COLORS.track);
      drawBar(ctx, barX, mid - bH / 2, Math.max(2, (row.pct / 100) * barW), bH, tierFill(row.pct));
      ctx.textAlign = 'right';
      ctx.font = `700 ${Math.min(30 * k, rowH * 0.7)}px ${DISPLAY}`;
      ctx.fillStyle = row.pct >= 90 ? COLORS.signal : row.pct > 10 ? COLORS.ink : COLORS.low;
      ctx.fillText(String(Math.round(row.pct)), x + rw, mid + 10 * k);
    });
    drawHalfwayLine(ctx, barX + barW / 2, top + 4 * k, top + rows.length * rowH - 2 * k);
  };

  if (land) {
    const y0 = barH;
    const y1 = h - footH;
    const sw = 420;
    const slant = 26;
    const plateH = 92;
    const left: Pt[] = [
      { x: 0, y: y0 },
      { x: sw + slant, y: y0 },
      { x: sw - slant, y: y1 },
      { x: 0, y: y1 },
    ];
    drawField(ctx, left, field);
    drawCutout(ctx, headshot, player, sw / 2 - 6, y1 - plateH + 36, 420, left, field.ink);
    ctx.save();
    polygon(ctx, left);
    ctx.clip();
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, y1 - plateH, sw + slant, plateH);
    ctx.restore();
    drawNamePlate(ctx, player, 28, y1, sw - 70, 1, 'left', 58);

    const x = sw + slant + 40;
    const cw = w - pad - x;
    ctx.textAlign = 'left';
    const kSize = fitText(ctx, kicker, cw, (sz) => `700 ${sz}px ${DISPLAY}`, 128, 48);
    ctx.fillStyle = COLORS.signal;
    ctx.fillText(kicker, x, y0 + 26 + kSize * 0.8);
    const lineY = y0 + 26 + kSize * 0.8 + 38;
    fitText(ctx, claimLine, cw, (sz) => `600 ${sz}px ${SANS}`, 26, 14);
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(claimLine, x, lineY);
    ctx.font = `500 13px ${SANS}`;
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(metaLine, x, lineY + 28);

    const figY = lineY + 48;
    drawFigures(x, figY, cw, 92, 50);
    const ranksY = figY + 92 + 26;
    drawRanks(x, ranksY, cw, y1 - 10 - ranksY, 4);
  } else {
    const y0 = barH;
    const heroH = format === 'story' ? 760 : 470;
    const y1 = y0 + heroH;
    const full: Pt[] = [
      { x: 0, y: y0 },
      { x: w, y: y0 },
      { x: w, y: y1 },
      { x: 0, y: y1 },
    ];
    drawField(ctx, full, field);

    // The surname fills the field; the player stands in front of it.
    const surname = player.lastName.toUpperCase();
    ctx.textAlign = 'left';
    if (player.firstName) {
      ctx.font = `600 ${22 * k}px ${SANS}`;
      ctx.fillStyle = field.ink;
      ctx.fillText(player.firstName, pad, y0 + 54);
    }
    const nameSize = fitText(
      ctx,
      surname,
      w - pad * 2,
      (sz) => `700 ${sz}px ${DISPLAY}`,
      Math.round(heroH * 0.6),
      96
    );
    ctx.fillStyle = field.ink;
    ctx.fillText(surname, pad - nameSize * 0.02, y0 + 70 + nameSize * 0.76);
    const cutH = Math.min(heroH * 0.74, 600);
    drawCutout(ctx, headshot, player, w * 0.72, y1, cutH, full, field.ink);

    const badgeH = 26 * k;
    const badgeW = clubBadgeWidth(player.squad, badgeH);
    const metaY = y1 + 50;
    drawClubBadge(ctx, player.squad, pad, metaY - badgeH * 0.8, badgeH);
    ctx.textAlign = 'left';
    fitText(ctx, metaLine, w - pad * 2 - badgeW - 14, (sz) => `500 ${sz}px ${SANS}`, Math.round(15 * k), 12);
    ctx.fillStyle = SOFT;
    ctx.fillText(metaLine, pad + badgeW + 12, metaY);

    const kSize = fitText(ctx, kicker, w - pad * 2, (sz) => `700 ${sz}px ${DISPLAY}`, 190, 70);
    ctx.fillStyle = COLORS.signal;
    const kY = metaY + 34 + kSize * 0.8;
    ctx.fillText(kicker, pad - kSize * 0.02, kY);
    fitText(ctx, claimLine, w - pad * 2, (sz) => `600 ${sz}px ${SANS}`, 38, 20);
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(claimLine, pad, kY + 52);

    const figY = kY + 86;
    const figH = 118;
    drawFigures(pad, figY, w - pad * 2, figH, 62);
    const ranksY = figY + figH + 34;
    const ranksBottom = h - footH - 16;
    const count = Math.max(2, Math.min(format === 'story' ? 6 : 4, Math.floor((ranksBottom - ranksY - 40) / 56)));
    drawRanks(pad, ranksY, w - pad * 2, ranksBottom - ranksY, count);
  }

  drawFooter(ctx, w, h, pad, footH, k, linkText, 'Per-90 rankings among the same position');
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
      [`800 48px ${DISPLAY}`, `700 48px ${DISPLAY}`, `600 48px ${DISPLAY}`, `500 14px ${SANS}`, `600 14px ${SANS}`].map(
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

export interface VsBuildOptions {
  plainLabels?: Record<string, string>;
}

export function buildVsRows(
  playerA: Player,
  playerB: Player,
  metrics: MetricDefinition[],
  mode: StatMode,
  options: VsBuildOptions = {}
): VsComparisonRow[] {
  const { plainLabels = {} } = options;
  const rows: VsComparisonRow[] = [];

  for (const metric of metrics) {
    const valA = getMetricValue(playerA, metric, mode);
    const valB = getMetricValue(playerB, metric, mode);
    if (valA === null || valB === null) continue;

    const formattedA = formatMetricValue(valA, metric, mode);
    const formattedB = formatMetricValue(valB, metric, mode);

    const maxMag = Math.max(Math.abs(valA), Math.abs(valB));
    const widthA = maxMag === 0 ? 0 : (Math.abs(valA) / maxMag) * 100;
    const widthB = maxMag === 0 ? 0 : (Math.abs(valB) / maxMag) * 100;
    const relativeGap = maxMag === 0 ? 0 : Math.abs(valA - valB) / maxMag;

    let winner: 'A' | 'B' | 'none' = 'none';
    if (formattedA !== formattedB && Math.abs(valA - valB) >= 1e-9) {
      if (metric.lowerIsBetter) {
        winner = valA < valB ? 'A' : 'B';
      } else {
        winner = valA > valB ? 'A' : 'B';
      }
    }

    rows.push({
      metric,
      plainLabel: plainLabels[metric.id] ?? metric.label,
      valA,
      valB,
      formattedA,
      formattedB,
      widthA,
      widthB,
      relativeGap,
      winner,
    });
  }

  return rows;
}
