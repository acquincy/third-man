import { cardFor, type SeasonCard } from '../services/playerRepository';
import type { PercentileProfile, Player, StatMode } from '../types/player';
import { getClubColors } from './clubColors';
import { buildClaim, posterField, posterSurname, type PlayerClaim, type PosterField } from './poster';
import { formatShortClubName } from './clubs';
import { getClubLogoUrl } from './clubLogos';
import { measureCrestBounds } from './crestBounds';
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
  /** The player's best ranking as a headline; computed from the profile when omitted. */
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
  /** Rounds won by each side and the verdict, from scoreVs. */
  score: VsResult['score'];
  verdict: VsResult['verdict'];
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

const COLORS = {
  bg: '#0A0B0D',
  surface: '#121317',
  surfaceAlt: '#1A1C21',
  stock: '#17161A',
  stock2: '#1F1E23',
  stockLine: 'rgba(242, 240, 234, 0.12)',
  hairline: 'rgba(242, 240, 234, 0.1)',
  hairlineStrong: 'rgba(242, 240, 234, 0.16)',
  ink: '#F2F0EA',
  muted: '#9C9B95',
  dim: '#5A5A62',
  signal: '#F5D500',
  low: '#E5484D',
  barMuted: '#52525B',
  track: 'rgba(242, 240, 234, 0.07)',
  rival: '#5AB8FF',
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

const LOSER = '#878680';
const SOFT = '#CBC9C2';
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
   Share cards. The season card from the page, drawn on canvas, in three
   formats: two cards and a scoreline for a head-to-head, one card and
   its strengths for a profile. The page address is printed on each.
   ------------------------------------------------------------------ */

type PosterFormat = 'land' | 'port' | 'story';

/** Frame foils, matching --foil-* in index.css. */
const RARITY_FOIL: Record<Rarity, string[]> = {
  base: ['#46464D', '#2A2A30', '#3C3C43'],
  rare: ['#F1F4F8', '#8E97A6', '#DFE4EC', '#7D8696'],
  elite: ['#FBE7A1', '#B98A25', '#F3D77C', '#A3761A'],
  icon: ['#8FF0DE', '#8FB6FF', '#D7A8FF', '#FFD98A', '#8FF0DE'],
};

const RARITY_INK: Record<Rarity, string> = {
  base: COLORS.muted,
  rare: '#C3CAD6',
  elite: '#DCB450',
  icon: '#9FE3D8',
};

function dashedLine(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, color: string) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x0, Math.round(y) + 0.5);
  ctx.lineTo(x1, Math.round(y) + 0.5);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.stroke();
  ctx.restore();
}

/** Breaks text into at most `maxLines` lines that fit `maxWidth` in the current font. */
function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = 2): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = `${kept[maxLines - 1]}…`;
  while (last.length > 2 && ctx.measureText(last).width > maxWidth) last = `${last.slice(0, -2)}…`;
  kept[maxLines - 1] = last;
  return kept;
}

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

/** The club field of a card: crest behind, the player in front, clipped to the field. */
function drawFieldArt(
  ctx: CanvasRenderingContext2D,
  player: Player,
  img: HTMLImageElement | null,
  field: PosterField,
  fx: number,
  fy: number,
  fw: number,
  fh: number,
  edge: number
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(fx, fy, fw, fh);
  ctx.clip();
  ctx.fillStyle = field.fill;
  ctx.fillRect(fx, fy, fw, fh);

  const cx = fx + fw / 2;
  const crest = cardLogos.get(player.squad);
  if (crest && crest.naturalWidth > 0) {
    // Zoom past the file's own padding so every crest's badge is the same size.
    const size = fh * 0.74;
    const b = measureCrestBounds(crest);
    const k = size / Math.max(b.w, b.h);
    const fit = Math.min(k / crest.naturalWidth, k / crest.naturalHeight);
    const dw = crest.naturalWidth * fit;
    const dh = crest.naturalHeight * fit;
    const sqX = cx - (b.x + b.w / 2) * k;
    const sqY = fy + fh * 0.07 + size / 2 - (b.y + b.h / 2) * k;
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(crest, sqX + (k - dw) / 2, sqY + (k - dh) / 2, dw, dh);
    ctx.restore();
  }

  const bottom = fy + fh - edge;
  if (img && img.naturalWidth > 0) {
    const height = fh * 0.86;
    const iw = (img.naturalWidth / img.naturalHeight) * height;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.38)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 8;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, cx - iw / 2, bottom - height, iw, height);
    ctx.restore();
  } else {
    const initials =
      ((player.firstName.trim()[0] ?? '') + (player.lastName.trim()[0] ?? '')).toUpperCase() || '?';
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = field.ink;
    ctx.textAlign = 'center';
    ctx.font = `800 ${Math.round(fh * 0.62)}px ${DISPLAY}`;
    ctx.fillText(initials, cx, bottom - fh * 0.06);
    ctx.globalAlpha = 1;
  }
  // The club's other colour as the foot of the field
  ctx.fillStyle = field.edge;
  ctx.fillRect(fx, fy + fh - edge, fw, edge);
  ctx.restore();
}

/**
 * The season card: the same matchday ticket as the page's PlayerCard. `w` sets every size
 * (the card is 5:7); `ground` is the colour behind it, which shows through the stub notches.
 */
function drawSeasonCard(
  ctx: CanvasRenderingContext2D,
  card: SeasonCard,
  headshot: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  ground: string
) {
  const { player } = card;
  const u = w / 100;
  const h = w * 1.4;
  const radius = 5.5 * u;
  const band = Math.max(2, 0.7 * u);
  const padX = 5 * u;
  const meta = 3.3 * u;
  const body = 3.7 * u;
  const field = posterField(player.squad);
  const surname = posterSurname(player).toUpperCase();

  // Frame: a band of foil, with its shadow
  const foil = RARITY_FOIL[card.rarity];
  const gradient = ctx.createLinearGradient(x, y, x + w * 0.7, y + h);
  foil.forEach((c, i) => gradient.addColorStop(i / (foil.length - 1), c));
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 9 * u;
  ctx.shadowOffsetY = 5 * u;
  roundedPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.restore();

  const ix = x + band;
  const iy = y + band;
  const iw = w - band * 2;
  const ih = h - band * 2;
  ctx.save();
  roundedPath(ctx, ix, iy, iw, ih, radius - band);
  ctx.fillStyle = COLORS.stock;
  ctx.fill();
  ctx.clip();

  // Stub: position chip and label, rarity
  const stubH = 13.5 * u - band;
  const stubMid = iy + stubH / 2;
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${meta}px ${SANS}`;
  const chipW = ctx.measureText(player.roleGroup).width + 3.4 * u;
  const chipH = 5.4 * u;
  roundedPath(ctx, x + padX, stubMid - chipH / 2, chipW, chipH, 1.2 * u);
  ctx.fillStyle = COLORS.stock2;
  ctx.fill();
  ctx.strokeStyle = COLORS.stockLine;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(player.roleGroup, x + padX + chipW / 2, stubMid + 0.2 * u);

  const rarity = RARITY_LABEL[card.rarity].toUpperCase();
  ctx.textAlign = 'right';
  ctx.fillStyle = RARITY_INK[card.rarity];
  ctx.fillText(rarity, x + w - padX, stubMid + 0.2 * u);
  const rarityW = ctx.measureText(rarity).width;
  const d = 1.25 * u;
  const dx = x + w - padX - rarityW - 2.6 * u;
  ctx.beginPath();
  ctx.moveTo(dx, stubMid - d);
  ctx.lineTo(dx + d, stubMid);
  ctx.lineTo(dx, stubMid + d);
  ctx.lineTo(dx - d, stubMid);
  ctx.closePath();
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.font = `500 ${meta}px ${SANS}`;
  ctx.fillStyle = SOFT;
  const posLabel = player.pos.label || player.roleGroup;
  const posMax = dx - d - (x + padX + chipW + 1.8 * u) - 2 * u;
  if (ctx.measureText(posLabel).width <= posMax) {
    ctx.fillText(posLabel, x + padX + chipW + 1.8 * u, stubMid + 0.2 * u);
  }
  ctx.textBaseline = 'alphabetic';

  // Heights below the field, so the field takes what is left
  const hasSkills = card.skills.length > 0;
  const footH = 11 * u;
  const skillsH = hasSkills ? 20.5 * u : 0;
  const plateH = 25.5 * u;
  const fieldTop = iy + stubH;
  const fieldH = ih - stubH - plateH - skillsH - footH;
  drawFieldArt(ctx, player, headshot, field, ix, fieldTop, iw, fieldH, Math.max(2, 0.7 * u));
  dashedLine(ctx, ix, ix + iw, fieldTop, 'rgba(242, 240, 234, 0.28)');

  // Name plate
  const plateTop = fieldTop + fieldH;
  ctx.textAlign = 'left';
  ctx.font = `500 ${meta}px ${SANS}`;
  ctx.fillStyle = COLORS.muted;
  if (player.firstName) ctx.fillText(player.firstName, x + padX, plateTop + 6.6 * u);
  const nameSize = fitText(ctx, surname, w - padX * 2, (sz) => `800 ${sz}px ${DISPLAY}`, Math.round(13 * u), 12);
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(surname, x + padX, plateTop + 7.6 * u + nameSize * 0.8);

  const lineY = plateTop + 22.2 * u;
  const lead = card.archetype ?? player.pos.label ?? player.roleGroup;
  ctx.font = `${card.archetype ? 600 : 500} ${meta}px ${SANS}`;
  ctx.fillStyle = card.archetype ? COLORS.ink : SOFT;
  ctx.fillText(lead, x + padX, lineY);
  let cursor = x + padX + ctx.measureText(lead).width + 1.6 * u;
  ctx.font = `500 ${meta}px ${SANS}`;
  ctx.fillStyle = LOSER;
  ctx.fillText('·', cursor, lineY);
  cursor += ctx.measureText('·').width + 1.6 * u;
  const badge = 3.6 * u;
  const club = formatShortClubName(player.squad);
  if (cursor + clubBadgeWidth(player.squad, badge) + 1.2 * u + ctx.measureText(club).width <= x + w - padX) {
    drawClubBadge(ctx, player.squad, cursor, lineY - badge * 0.84, badge);
    ctx.fillStyle = SOFT;
    ctx.fillText(club, cursor + clubBadgeWidth(player.squad, badge) + 1.2 * u, lineY);
  }

  // Best skills
  if (hasSkills) {
    const rowH = 5.7 * u;
    const top = plateTop + plateH;
    const barX = x + padX + 36.6 * u;
    const barW = w - padX * 2 - 36.6 * u - 9.6 * u;
    card.skills.slice(0, 3).forEach((skill, i) => {
      const mid = top + i * rowH + rowH / 2;
      ctx.textAlign = 'left';
      ctx.font = `500 ${body}px ${SANS}`;
      ctx.fillStyle = SOFT;
      ctx.fillText(skill.name, x + padX, mid + body * 0.36);
      drawHalfwayBar(ctx, barX, mid - 0.85 * u, barW, 1.7 * u, skill.pct, COLORS.stock2);
      ctx.textAlign = 'right';
      ctx.font = `600 ${body}px ${SANS}`;
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(String(skill.pct), x + w - padX, mid + body * 0.36);
    });
  }

  // Footer stub: the sample
  const footTop = iy + ih - footH;
  dashedLine(ctx, ix, ix + iw, footTop, COLORS.stockLine);
  ctx.textAlign = 'left';
  ctx.font = `500 ${meta}px ${SANS}`;
  ctx.fillStyle = COLORS.muted;
  ctx.fillText(
    `${player.minutes.toLocaleString('en-US')} min · ${player.matchesPlayed} ${player.matchesPlayed === 1 ? 'game' : 'games'}`,
    x + padX,
    footTop + footH / 2 + meta * 0.36
  );
  if (!player.qualified) {
    ctx.textAlign = 'right';
    ctx.fillStyle = SOFT;
    ctx.fillText('Early read', x + w - padX, footTop + footH / 2 + meta * 0.36);
  }
  ctx.restore();

  // Ticket notches where the stub tears off
  ctx.fillStyle = ground;
  for (const nx of [x, x + w]) {
    ctx.beginPath();
    ctx.arc(nx, y + 13.5 * u, 2.6 * u, 0, Math.PI * 2);
    ctx.fill();
  }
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

/** The rounds that decided it: the widest winning gaps first, draws only to fill the list. */
function pickDecisiveRows(rows: VsComparisonRow[], count: number): VsComparisonRow[] {
  const byGap = (a: VsComparisonRow, b: VsComparisonRow) => b.relativeGap - a.relativeGap;
  const won = rows.filter((r) => r.outcome === 'A' || r.outcome === 'B').sort(byGap);
  const drawn = rows.filter((r) => r.outcome === 'draw').sort(byGap);
  return [...won, ...drawn].slice(0, count);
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
  compact: boolean
) {
  if (rows.length === 0) return;
  const rowH = h / rows.length;
  let valSize = Math.min((compact ? 30 : 40) * k, rowH * 0.7);
  const labelSize = (compact ? 13 : 15) * k;
  const labelW = (compact ? 190 : 250) * k;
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
      ctx.fillStyle = 'rgba(242, 240, 234, 0.07)';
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

/** Scoreline, tally, verdict headline and sentence, centred on `cx`. Returns the last baseline. */
function drawScoreBlock(
  ctx: CanvasRenderingContext2D,
  payload: VsCardPayload,
  cx: number,
  top: number,
  maxW: number,
  k: number,
  scoreSize: number,
  headMax: number
): number {
  const { score, verdict } = payload;
  const a = String(score.a);
  const b = String(score.b);
  ctx.font = `900 ${scoreSize}px ${DISPLAY}`;
  const dashW = ctx.measureText('–').width;
  const gap = scoreSize * 0.05;
  const baseline = top + scoreSize * 0.73;
  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(a, cx - dashW / 2 - gap, baseline);
  ctx.textAlign = 'left';
  ctx.fillText(b, cx + dashW / 2 + gap, baseline);
  ctx.textAlign = 'center';
  ctx.fillStyle = LOSER;
  ctx.fillText('–', cx, baseline);

  let y = baseline;
  if (score.draws > 0) {
    y += 26 * k;
    ctx.font = `500 ${15 * k}px ${SANS}`;
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(`(${score.draws} drawn)`, cx, y);
  }

  const head = verdict.headline.toUpperCase();
  const headSize = fitText(ctx, head, maxW, (sz) => `800 ${sz}px ${DISPLAY}`, Math.round(headMax), 28);
  y += 20 * k + headSize * 0.78;
  ctx.fillStyle = COLORS.signal;
  ctx.fillText(head, cx, y);

  ctx.font = `500 ${17 * k}px ${SANS}`;
  ctx.fillStyle = SOFT;
  for (const line of wrapText(ctx, verdict.line, maxW, 2)) {
    y += 25 * k;
    ctx.fillText(line, cx, y);
  }
  return y;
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
  const k = land ? 1 : 1.3;
  const pad = land ? 40 : 56;
  const barH = land ? 60 : 96;
  const footH = land ? 54 : 84;
  // Rounds are always decided per 90; the note says what the figures on the card are.
  const sample = `Rounds decided on per-90 rates${mode === 'total' ? ', season totals shown' : ''}  ·  ${
    playerA.lastName
  } ${playerA.minutes.toLocaleString('en-US')} min  ·  ${playerB.lastName} ${playerB.minutes.toLocaleString('en-US')} min`;

  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, w, h);
  // A Champions League comparison says so; a league one needs no label.
  drawTopBar(ctx, w, pad, barH, k, `Head to head  ·  ${playerA.comp === 'ucl' ? 'Champions League ' : ''}2026/27`);

  let tapeTop: number;
  let tapeBottom: number;
  let tapeRows: number;
  if (land) {
    // Cards at the edges, the score between them, the tape underneath
    const cardW = 244;
    const cardY = barH + 12;
    drawSeasonCard(ctx, cardA, headshotA, pad, cardY, cardW, COLORS.bg);
    drawSeasonCard(ctx, cardB, headshotB, w - pad - cardW, cardY, cardW, COLORS.bg);
    const centreW = w - (pad + cardW + 36) * 2;
    drawScoreBlock(ctx, payload, w / 2, cardY + 14, centreW, k, 150, 62);
    tapeTop = cardY + cardW * 1.4 + 22;
    tapeBottom = h - footH - 30;
    tapeRows = 4;
  } else {
    const story = format === 'story';
    const cardW = story ? 440 : 380;
    const gap = 60;
    const cardY = barH + (story ? 54 : 18);
    const x0 = (w - cardW * 2 - gap) / 2;
    drawSeasonCard(ctx, cardA, headshotA, x0, cardY, cardW, COLORS.bg);
    drawSeasonCard(ctx, cardB, headshotB, x0 + cardW + gap, cardY, cardW, COLORS.bg);
    const blockTop = cardY + cardW * 1.4 + (story ? 56 : 30);
    const blockBottom = drawScoreBlock(ctx, payload, w / 2, blockTop, w - pad * 2, k, story ? 230 : 170, story ? 100 : 78);
    tapeTop = blockBottom + (story ? 50 : 28);
    tapeBottom = h - footH - (story ? 70 : 46);
    tapeRows = story ? Math.min(6, Math.max(4, Math.floor((tapeBottom - tapeTop) / 78))) : 4;
  }

  drawTape(ctx, pickDecisiveRows(rows, tapeRows), pad, tapeTop, w - pad * 2, tapeBottom - tapeTop, k, land);
  ctx.textAlign = 'center';
  fitText(ctx, sample, w - pad * 2, (sz) => `500 ${sz}px ${SANS}`, Math.round(12 * k), 9);
  ctx.fillStyle = COLORS.muted;
  ctx.fillText(sample, w / 2, tapeBottom + (land ? 17 : 30));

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
      ctx.fillStyle = COLORS.hairline;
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
  const { player, evaluations, peerLabel, meetsThreshold } = profile;
  const card = payload.card ?? cardFor(player);
  const claim = payload.claim !== undefined ? payload.claim : buildClaim(evaluations, peerLabel, meetsThreshold);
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
  drawTopBar(ctx, w, pad, barH, k, `${player.comp === 'ucl' ? 'Champions League' : player.league}  ·  2026/27`);

  /** The claim, or the headline figures when the numbers make no claim. Returns the bottom. */
  const drawLead = (x: number, top: number, width: number, align: 'left' | 'center', kickerSize: number): number => {
    const ax = align === 'left' ? x : x + width / 2;
    ctx.textAlign = align;
    if (claim) {
      const kicker = claim.kicker.toUpperCase();
      const size = fitText(ctx, kicker, width, (sz) => `900 ${sz}px ${DISPLAY}`, Math.round(kickerSize), 40);
      const base = top + size * 0.76;
      ctx.fillStyle = COLORS.signal;
      ctx.fillText(kicker, ax, base);
      ctx.font = `500 ${18 * k}px ${SANS}`;
      ctx.fillStyle = SOFT;
      let y = base + 8 * k;
      for (const line of wrapText(ctx, claim.line, width, 2)) {
        y += 26 * k;
        ctx.fillText(line, ax, y);
      }
      return y;
    }
    // No claim: three plain figures
    const colW = width / Math.max(1, tiles.length);
    tiles.forEach((tile, i) => {
      const tx = align === 'left' ? x + i * colW : x + i * colW + colW / 2;
      fitText(ctx, tile.label, colW - 14 * k, (sz) => `500 ${sz}px ${SANS}`, Math.round(14 * k), 10);
      ctx.fillStyle = COLORS.muted;
      ctx.fillText(tile.label, tx, top + 16 * k);
      ctx.font = `800 ${kickerSize * 0.55}px ${DISPLAY}`;
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(tile.value, tx, top + 22 * k + kickerSize * 0.46);
    });
    return top + 22 * k + kickerSize * 0.46;
  };

  const strengths = card.strengths.slice(0, 3);
  const heading = (text: string, x: number, y: number) => {
    ctx.textAlign = 'left';
    ctx.font = `500 ${14 * k}px ${SANS}`;
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(text, x, y);
  };

  if (land) {
    // The card on the left, the claim and strengths beside it
    const cardW = 372;
    const cardY = barH + 10;
    drawSeasonCard(ctx, card, headshot, pad, cardY, cardW, COLORS.bg);
    const x = pad + cardW + 52;
    const width = w - x - pad;

    ctx.textAlign = 'left';
    const name = player.name.toUpperCase();
    const nameSize = fitText(ctx, name, width, (sz) => `800 ${sz}px ${DISPLAY}`, 64, 30);
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(name, x, cardY + 14 + nameSize * 0.78);
    ctx.font = `500 17px ${SANS}`;
    ctx.fillStyle = SOFT;
    const sub = [`${RARITY_LABEL[card.rarity]} card`, card.archetype, formatShortClubName(player.squad)]
      .filter(Boolean)
      .join('  ·  ');
    ctx.fillText(sub, x, cardY + 14 + nameSize * 0.78 + 30);

    const leadBottom = drawLead(x, cardY + 124, width, 'left', 132);
    if (strengths.length > 0) {
      const top = Math.max(leadBottom + 34, cardY + 330);
      heading('Strengths', x, top);
      const rowsTop = top + 12;
      const rowH = Math.min(52, (h - footH - 40 - rowsTop) / strengths.length);
      drawStandings(ctx, strengths, x, rowsTop, width, rowH, k);
    }
    ctx.textAlign = 'left';
    fitText(ctx, caption, width, (sz) => `500 ${sz}px ${SANS}`, 12, 9);
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(caption, x, h - footH - 14);
  } else {
    // The card on top, the claim and strengths under it
    const cardW = story ? 640 : 470;
    const cardY = barH + (story ? 60 : 16);
    drawSeasonCard(ctx, card, headshot, (w - cardW) / 2, cardY, cardW, COLORS.bg);
    const width = w - pad * 2;
    let y = drawLead(pad, cardY + cardW * 1.4 + (story ? 64 : 34), width, 'center', story ? 180 : 132);

    if (strengths.length > 0) {
      y += story ? 80 : 46;
      heading('Strengths', pad, y);
      const rowsTop = y + 14;
      const bottom = h - footH - (story ? 90 : 50);
      const rowH = Math.min(story ? 128 : 62, (bottom - rowsTop) / strengths.length);
      drawStandings(ctx, strengths, pad, rowsTop, width, rowH, k);
    }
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
 * Display rows for a scored head-to-head: one per round, in the order scoreVs judged them.
 * `mode` only changes which figures are shown; the winner of each round comes from the result.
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
      winner: round.outcome === 'A' || round.outcome === 'B' ? round.outcome : 'none',
      outcome: round.outcome,
    };
  });
}
