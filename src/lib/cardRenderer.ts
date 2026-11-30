import type {
  MetricDefinition,
  PercentileProfile,
  Player,
  StatMode,
} from '../types/player';
import { formatShortClubName } from './csvAdapter';
import { formatMetricValue, getMetricValue } from './statsEngine';

export type CardAspectRatio = '16:9' | '4:5';

export interface DossierHeadlineStat {
  label: string;
  value: string;
}

export interface DossierRadarAxis {
  label: string;
  shortLabel: string;
  pct: number | null;
  value: string;
  isTop: boolean;
}

export interface DossierCardPayload {
  kind: 'dossier';
  profile: PercentileProfile;
  headlineStats?: DossierHeadlineStat[];
  radarAxes?: DossierRadarAxis[];
  customHeadline?: string;
  showGridTexture?: boolean;
}

export interface VerdictComparisonRow {
  metric: MetricDefinition;
  valA: number | null;
  valB: number | null;
  formattedA: string;
  formattedB: string;
  pctA: number | null;
  pctB: number | null;
  winner: 'A' | 'B' | 'tie' | 'none';
}

export interface VerdictCardPayload {
  kind: 'verdict';
  playerA: Player;
  playerB: Player;
  rows: VerdictComparisonRow[];
  winsA: number;
  winsB: number;
  ties: number;
  mode: StatMode;
  minMinutes: number;
  customHeadline?: string;
  showGridTexture?: boolean;
}

export type ExportCardPayload = DossierCardPayload | VerdictCardPayload;

const COLORS = {
  bg: '#09090B',
  surface: '#111216',
  surfaceAlt: '#14161C',
  hairline: '#1F2229',
  hairlineStrong: '#2C303A',
  ink: '#F4F4F5',
  muted: '#8A8F98',
  dim: '#5A5F6B',
  emerald: '#10B981',
  amber: '#F59E0B',
  rose: '#F43F5E',
  barMuted: '#323642',
  track: '#181A20',
};

function tierColor(pct: number | null): string {
  if (pct === null) return COLORS.barMuted;
  if (pct >= 75) return COLORS.emerald;
  if (pct >= 40) return COLORS.amber;
  return COLORS.rose;
}

function drawPitchAngleMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  ctx.strokeStyle = COLORS.ink;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';

  // Outer pitch corner frame
  ctx.beginPath();
  ctx.moveTo(x, y + size);
  ctx.lineTo(x, y);
  ctx.lineTo(x + size, y);
  ctx.stroke();

  // Third-man diagonal run vector (emerald accent)
  ctx.strokeStyle = COLORS.emerald;
  ctx.beginPath();
  ctx.moveTo(x + size * 0.22, y + size * 0.88);
  ctx.lineTo(x + size * 0.62, y + size * 0.42);
  ctx.lineTo(x + size * 0.96, y + size * 0.56);
  ctx.stroke();

  // Subtle third-man terminal point
  ctx.fillStyle = COLORS.emerald;
  ctx.beginPath();
  ctx.arc(x + size * 0.96, y + size * 0.56, 2.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawSubtleGrid(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.022)';
  ctx.lineWidth = 1;
  const step = 48;
  for (let x = step; x < w; x += step) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
    ctx.stroke();
  }
  for (let y = step; y < h; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
    ctx.stroke();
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

function drawFooter(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  padX: number,
  mode: StatMode,
  minMinutes: number,
  extraNote: string
) {
  const footerY = h - 46;
  ctx.strokeStyle = COLORS.hairline;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, footerY - 22);
  ctx.lineTo(w - padX, footerY - 22);
  ctx.stroke();

  ctx.font = '500 12px "JetBrains Mono", monospace';
  ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'left';
  ctx.fillText(
    `2026/27 TOP-5 EUROPEAN LEAGUES  ·  ${mode === 'per90' ? 'PER 90' : 'SEASON TOTALS'}  ·  MIN ${minMinutes} MINS`,
    padX,
    footerY
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.dim;
  ctx.fillText(extraNote, w - padX, footerY);
}

function drawMasthead(
  ctx: CanvasRenderingContext2D,
  w: number,
  padX: number,
  padY: number,
  kicker: string
) {
  drawPitchAngleMark(ctx, padX, padY + 2, 18);

  ctx.font = '600 19px "Fraunces", Georgia, serif';
  ctx.fillStyle = COLORS.ink;
  ctx.textAlign = 'left';
  ctx.fillText('THIRD MAN', padX + 28, padY + 18);

  ctx.font = '500 12px "JetBrains Mono", monospace';
  ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'right';
  ctx.fillText(kicker.toUpperCase(), w - padX, padY + 16);

  ctx.strokeStyle = COLORS.hairline;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, padY + 34);
  ctx.lineTo(w - padX, padY + 34);
  ctx.stroke();
}

function renderDossierCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  payload: DossierCardPayload
) {
  const {
    profile,
    headlineStats,
    radarAxes,
    customHeadline,
    showGridTexture = true,
  } = payload;
  const { player, evaluations, mode, minMinutes, peerCount, roleGroup } = profile;
  const isPortrait = h > w;
  const padX = isPortrait ? 60 : 54;
  const padY = isPortrait ? 48 : 34;

  // Base matte obsidian background
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, w, h);

  if (showGridTexture) {
    drawSubtleGrid(ctx, w, h);
  }

  // Outer hairline editorial frame
  ctx.strokeStyle = COLORS.hairline;
  ctx.lineWidth = 1;
  ctx.strokeRect(16.5, 16.5, w - 33, h - 33);

  drawMasthead(
    ctx,
    w,
    padX,
    padY,
    customHeadline?.trim() || `PLAYER DOSSIER  ·  ${roleGroup} PERCENTILES`
  );

  // Derive fallback headline stats & radar axes if omitted
  const defaultRoleThird =
    roleGroup === 'GK'
      ? { label: 'Saves', value: String(player.metrics['Saves'] ?? 0) }
      : roleGroup === 'DEF' || roleGroup === 'MID'
        ? {
            label: 'Tackles + interceptions',
            value: String((player.metrics['TklW'] ?? 0) + (player.metrics['Int'] ?? 0)),
          }
        : { label: 'Shots', value: String(player.metrics['Sh'] ?? 0) };

  const cards = headlineStats ?? [
    { label: 'Goals', value: String(player.metrics['Gls'] ?? 0) },
    { label: 'Assists', value: String(player.metrics['Ast'] ?? 0) },
    defaultRoleThird,
  ];

  const rawAxes =
    radarAxes && radarAxes.length >= 3
      ? radarAxes
      : (() => {
          const slice = evaluations.slice(0, 7);
          const topIds = new Set(
            [...slice]
              .filter((e) => e.percentile !== null)
              .sort((a, b) => (b.percentile ?? 0) - (a.percentile ?? 0))
              .slice(0, 3)
              .map((e) => e.metric.id)
          );
          return slice.map((e) => ({
            label: e.metric.label,
            shortLabel: e.metric.shortLabel,
            pct: e.percentile,
            value: e.formattedValue,
            isTop: topIds.has(e.metric.id),
          }));
        })();

  // Header Identity Block
  const headerTop = padY + 62;
  const maxNameW = isPortrait ? w - padX * 2 : 520;

  if (player.firstName) {
    ctx.font = '500 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = COLORS.muted;
    ctx.textAlign = 'left';
    ctx.fillText(player.firstName, padX, headerTop);
  }

  const surnameY = player.firstName ? headerTop + 48 : headerTop + 34;
  fitText(
    ctx,
    player.lastName,
    maxNameW,
    (sz) => `600 ${sz}px "Fraunces", Georgia, serif`,
    isPortrait ? 60 : 54,
    30
  );
  ctx.fillStyle = COLORS.ink;
  ctx.textAlign = 'left';
  ctx.fillText(player.lastName, padX, surnameY);

  // Metadata line + plain playing-time line
  const metaParts = [
    formatShortClubName(player.squad),
    player.league,
    `${player.rawPos} (${roleGroup})`,
    player.nationCode,
    player.age ? `Age ${player.age}` : null,
  ].filter(Boolean);

  ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = COLORS.muted;
  ctx.fillText(metaParts.join('  ·  '), padX, surnameY + 28);

  const playTimeLine = `${player.minutes.toLocaleString('en-US')} min  ·  ${player.nineties.toFixed(1)} full matches  ·  ${player.starts} starts`;
  ctx.font = '500 13px "JetBrains Mono", monospace';
  ctx.fillStyle = COLORS.dim;
  ctx.fillText(playTimeLine, padX, surnameY + 52);

  // Helper to draw the 3 headline strip cards
  const drawHeadlineCards = (xStart: number, yStart: number, totalW: number, cardH: number) => {
    const gap = 14;
    const cardW = (totalW - gap * 2) / 3;
    cards.slice(0, 3).forEach((card, i) => {
      const cx = xStart + i * (cardW + gap);
      ctx.fillStyle = COLORS.surface;
      ctx.fillRect(cx, yStart, cardW, cardH);
      ctx.strokeStyle = COLORS.hairline;
      ctx.lineWidth = 1;
      ctx.strokeRect(cx + 0.5, yStart + 0.5, cardW - 1, cardH - 1);

      ctx.textAlign = 'left';
      ctx.font = '500 12px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = COLORS.muted;
      ctx.fillText(card.label, cx + 18, yStart + 28);

      ctx.font = '600 34px "JetBrains Mono", monospace';
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(card.value, cx + 18, yStart + cardH - 22);
    });
  };

  // Helper to draw Shape Profile Radar with Top 3 Strengths highlighted
  const drawRadarGraphic = (centerX: number, centerY: number, maxR: number) => {
    const count = rawAxes.length;
    if (count < 3) return;

    const polar = (idx: number, pct: number) => {
      const angle = (Math.PI * 2 * idx) / count - Math.PI / 2;
      const r = (Math.max(4, Math.min(100, pct)) / 100) * maxR;
      return { x: centerX + r * Math.cos(angle), y: centerY + r * Math.sin(angle), angle };
    };

    // Concentric rings (50th dashed)
    [25, 50, 75, 100].forEach((ring) => {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const pt = polar(i, ring);
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.closePath();
      if (ring === 50) {
        ctx.strokeStyle = '#3E3E47';
        ctx.lineWidth = 1.25;
        ctx.setLineDash([4, 4]);
      } else {
        ctx.strokeStyle = COLORS.hairline;
        ctx.lineWidth = 1;
      }
      ctx.stroke();
      ctx.restore();
    });

    // Axis spokes
    rawAxes.forEach((ax, i) => {
      const outer = polar(i, 100);
      ctx.beginPath();
      ctx.moveTo(centerX, centerY);
      ctx.lineTo(outer.x, outer.y);
      ctx.strokeStyle = ax.isTop ? 'rgba(16, 185, 129, 0.28)' : COLORS.hairline;
      ctx.lineWidth = 1;
      ctx.stroke();
    });

    // Filled radar polygon
    ctx.save();
    ctx.beginPath();
    rawAxes.forEach((ax, i) => {
      const pt = polar(i, ax.pct ?? 0);
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
    ctx.fill();
    ctx.strokeStyle = COLORS.emerald;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();

    // Vertices + labels
    rawAxes.forEach((ax, i) => {
      const pos = polar(i, ax.pct ?? 0);
      const labelPos = polar(i, 118);

      if (ax.isTop) {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 9, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.4)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(pos.x, pos.y, ax.isTop ? 5.5 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.emerald;
      ctx.fill();
      ctx.strokeStyle = COLORS.bg;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const cos = Math.cos(labelPos.angle);
      ctx.textAlign = cos > 0.28 ? 'left' : cos < -0.28 ? 'right' : 'center';
      ctx.font = `${ax.isTop ? '600' : '500'} 13px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = ax.isTop ? COLORS.emerald : COLORS.dim;
      ctx.fillText(ax.label, labelPos.x, labelPos.y + 4);
    });

    // 50th ring label
    ctx.textAlign = 'left';
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.fillStyle = COLORS.dim;
    ctx.fillText('50', centerX + 5, centerY - maxR * 0.5 + 4);
  };

  if (!isPortrait) {
    // 16:9 Landscape: Left column = Header + 3 Headline Cards + Top 3 Strengths; Right column = Radar
    const leftW = 556;
    const stripTop = surnameY + 86;
    drawHeadlineCards(padX, stripTop, leftW, 100);

    // Subtle divider + Top 3 highlighted strengths readout below headline cards
    const strengthsTop = stripTop + 128;
    ctx.strokeStyle = COLORS.hairline;
    ctx.beginPath();
    ctx.moveTo(padX, strengthsTop);
    ctx.lineTo(padX + leftW, strengthsTop);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillStyle = COLORS.dim;
    ctx.fillText(
      `TOP 3 STRENGTHS  ·  PER-90 PERCENTILES VS ${peerCount} ${roleGroup} PEERS`,
      padX,
      strengthsTop + 26
    );

    const topAxes = rawAxes
      .filter((a) => a.isTop && a.pct !== null)
      .sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0));

    topAxes.slice(0, 3).forEach((ax, idx) => {
      const rowY = strengthsTop + 56 + idx * 42;
      ctx.textAlign = 'left';
      ctx.font = '500 15px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(ax.label, padX, rowY);

      ctx.textAlign = 'right';
      ctx.font = '500 14px "JetBrains Mono", monospace';
      ctx.fillStyle = COLORS.muted;
      ctx.fillText(ax.value, padX + leftW - 54, rowY);

      ctx.font = '600 16px "JetBrains Mono", monospace';
      ctx.fillStyle = COLORS.emerald;
      ctx.fillText(`${ax.pct}`, padX + leftW, rowY);
    });

    // Right Radar Stage
    const radarCX = w - padX - 244;
    const radarCY = h / 2 + 12;
    drawRadarGraphic(radarCX, radarCY, 148);

    ctx.textAlign = 'center';
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillStyle = COLORS.dim;
    ctx.fillText('SHAPE PROFILE  ·  DASHED RING = 50TH PCTL', radarCX, h - 84);
  } else {
    // 4:5 Portrait: Header -> 3 Headline Cards -> Prominent Radar -> Top 3 Strengths
    const fullW = w - padX * 2;
    const stripTop = surnameY + 84;
    drawHeadlineCards(padX, stripTop, fullW, 112);

    const dividerY = stripTop + 136;
    ctx.strokeStyle = COLORS.hairline;
    ctx.beginPath();
    ctx.moveTo(padX, dividerY);
    ctx.lineTo(w - padX, dividerY);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = '500 12px "JetBrains Mono", monospace';
    ctx.fillStyle = COLORS.dim;
    ctx.fillText('SHAPE PROFILE  ·  TOP 3 STRENGTHS HIGHLIGHTED', padX, dividerY + 28);

    const radarCX = w / 2;
    const radarCY = dividerY + 340;
    drawRadarGraphic(radarCX, radarCY, 232);

    const strengthsTop = dividerY + 670;
    ctx.strokeStyle = COLORS.hairline;
    ctx.beginPath();
    ctx.moveTo(padX, strengthsTop);
    ctx.lineTo(w - padX, strengthsTop);
    ctx.stroke();

    const topAxes = rawAxes
      .filter((a) => a.isTop && a.pct !== null)
      .sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0));

    topAxes.slice(0, 3).forEach((ax, idx) => {
      const rowY = strengthsTop + 42 + idx * 48;
      ctx.textAlign = 'left';
      ctx.font = '500 16px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(ax.label, padX, rowY);

      ctx.textAlign = 'right';
      ctx.font = '500 15px "JetBrains Mono", monospace';
      ctx.fillStyle = COLORS.muted;
      ctx.fillText(ax.value, w - padX - 64, rowY);

      ctx.font = '600 18px "JetBrains Mono", monospace';
      ctx.fillStyle = COLORS.emerald;
      ctx.fillText(`${ax.pct}`, w - padX, rowY);
    });
  }

  drawFooter(
    ctx,
    w,
    h,
    padX,
    mode,
    minMinutes,
    `THIRD MAN  ·  ${peerCount} ${roleGroup} PEERS`
  );
}

function renderVerdictCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  payload: VerdictCardPayload
) {
  const {
    playerA,
    playerB,
    rows,
    winsA,
    winsB,
    ties,
    mode,
    minMinutes,
    customHeadline,
    showGridTexture = true,
  } = payload;
  const isPortrait = h > w;
  const padX = isPortrait ? 56 : 52;
  const padY = isPortrait ? 48 : 34;

  // Base matte obsidian background
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, w, h);

  if (showGridTexture) {
    drawSubtleGrid(ctx, w, h);
  }

  // Outer editorial frame
  ctx.strokeStyle = COLORS.hairline;
  ctx.lineWidth = 1;
  ctx.strokeRect(16.5, 16.5, w - 33, h - 33);

  drawMasthead(
    ctx,
    w,
    padX,
    padY,
    customHeadline?.trim() || '1V1 VERDICT  ·  HEAD-TO-HEAD COMPARISON'
  );

  // Player A (Left) vs Player B (Right) Header
  const headerTop = padY + 62;
  const centerX = w / 2;
  const sideMaxW = centerX - padX - 88;

  // First names
  ctx.font = '500 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'left';
  if (playerA.firstName) ctx.fillText(playerA.firstName, padX, headerTop);
  ctx.textAlign = 'right';
  if (playerB.firstName) ctx.fillText(playerB.firstName, w - padX, headerTop);

  // Surnames
  const surnameY = headerTop + 42;
  fitText(
    ctx,
    playerA.lastName,
    sideMaxW,
    (sz) => `600 ${sz}px "Fraunces", Georgia, serif`,
    isPortrait ? 46 : 44,
    24
  );
  ctx.fillStyle = COLORS.ink;
  ctx.textAlign = 'left';
  ctx.fillText(playerA.lastName, padX, surnameY);

  fitText(
    ctx,
    playerB.lastName,
    sideMaxW,
    (sz) => `600 ${sz}px "Fraunces", Georgia, serif`,
    isPortrait ? 46 : 44,
    24
  );
  ctx.fillStyle = COLORS.ink;
  ctx.textAlign = 'right';
  ctx.fillText(playerB.lastName, w - padX, surnameY);

  // Center tally readout
  ctx.textAlign = 'center';
  ctx.font = '500 11px "JetBrains Mono", monospace';
  ctx.fillStyle = COLORS.dim;
  ctx.fillText('VERDICT', centerX, headerTop + 4);

  ctx.font = '600 28px "JetBrains Mono", monospace';
  ctx.fillStyle = COLORS.ink;
  const tallyText = `${winsA} — ${winsB}`;
  ctx.fillText(tallyText, centerX, headerTop + 36);

  if (ties > 0) {
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(`${ties} EVEN`, centerX, headerTop + 56);
  }

  // Metadata lines
  ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'left';
  ctx.fillText(
    `${formatShortClubName(playerA.squad)}  ·  ${playerA.roleGroup}  ·  ${playerA.minutes}'`,
    padX,
    surnameY + 24
  );
  ctx.textAlign = 'right';
  ctx.fillText(
    `${formatShortClubName(playerB.squad)}  ·  ${playerB.roleGroup}  ·  ${playerB.minutes}'`,
    w - padX,
    surnameY + 24
  );

  // Header divider
  const chartTop = surnameY + 46;
  ctx.strokeStyle = COLORS.hairline;
  ctx.beginPath();
  ctx.moveTo(padX, chartTop);
  ctx.lineTo(w - padX, chartTop);
  ctx.stroke();

  // Diverging Horizontal Bars
  const displayRows = rows.slice(0, isPortrait ? 10 : 8);
  const availH = h - chartTop - 92;
  const rowH = Math.min(isPortrait ? 86 : 46, Math.floor((availH - 22) / Math.max(displayRows.length, 1)));
  const centerLabelW = isPortrait ? 190 : 186;
  const valColW = 76;
  const leftTrackEnd = centerX - centerLabelW / 2 - 14;
  const leftTrackStart = padX + valColW + 14;
  const rightTrackStart = centerX + centerLabelW / 2 + 14;
  const rightTrackEnd = w - padX - valColW - 14;
  const maxBarW = Math.max(80, leftTrackEnd - leftTrackStart);

  // Column legend
  const legendY = chartTop + 22;
  ctx.font = '500 11px "JetBrains Mono", monospace';
  ctx.fillStyle = COLORS.dim;
  ctx.textAlign = 'left';
  ctx.fillText(mode === 'per90' ? 'PER 90' : 'TOTAL', padX, legendY);
  ctx.textAlign = 'center';
  ctx.fillText('METRIC  (BARS SCALED BY POSITIONAL PERCENTILE)', centerX, legendY);
  ctx.textAlign = 'right';
  ctx.fillText(mode === 'per90' ? 'PER 90' : 'TOTAL', w - padX, legendY);

  const startY = legendY + 18;
  const barH = isPortrait ? 16 : 12;

  displayRows.forEach((row, idx) => {
    const y = startY + idx * rowH;
    const midY = y + rowH / 2;

    const aWins = row.winner === 'A';
    const bWins = row.winner === 'B';
    const isTie = row.winner === 'tie';

    // Left value (Player A)
    ctx.textAlign = 'left';
    ctx.font = `${aWins ? '600' : '500'} 15px "JetBrains Mono", monospace`;
    ctx.fillStyle = aWins ? COLORS.emerald : isTie ? COLORS.amber : COLORS.ink;
    ctx.fillText(row.formattedA, padX, midY + 5);

    // Right value (Player B)
    ctx.textAlign = 'right';
    ctx.font = `${bWins ? '600' : '500'} 15px "JetBrains Mono", monospace`;
    ctx.fillStyle = bWins ? COLORS.emerald : isTie ? COLORS.amber : COLORS.ink;
    ctx.fillText(row.formattedB, w - padX, midY + 5);

    // Center Metric Label
    ctx.textAlign = 'center';
    ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(row.metric.label, centerX, midY + 4);

    // Left track & diverging fill (grows leftward from leftTrackEnd)
    const trackY = midY - barH / 2 - 1;
    ctx.fillStyle = COLORS.track;
    ctx.fillRect(leftTrackStart, trackY, maxBarW, barH);
    ctx.fillRect(rightTrackStart, trackY, maxBarW, barH);

    // Compute bar ratios (prefer percentile, fallback to relative raw magnitude)
    let ratioA = row.pctA !== null ? row.pctA / 100 : 0;
    let ratioB = row.pctB !== null ? row.pctB / 100 : 0;
    if (row.pctA === null && row.pctB === null && row.valA !== null && row.valB !== null) {
      const m = Math.max(Math.abs(row.valA), Math.abs(row.valB), 0.001);
      ratioA = Math.abs(row.valA) / m;
      ratioB = Math.abs(row.valB) / m;
    }

    const wA = Math.max(ratioA > 0 ? 4 : 0, ratioA * maxBarW);
    const wB = Math.max(ratioB > 0 ? 4 : 0, ratioB * maxBarW);

    ctx.fillStyle = aWins ? COLORS.emerald : isTie ? COLORS.amber : COLORS.barMuted;
    ctx.fillRect(leftTrackEnd - wA, trackY, wA, barH);

    ctx.fillStyle = bWins ? COLORS.emerald : isTie ? COLORS.amber : COLORS.barMuted;
    ctx.fillRect(rightTrackStart, trackY, wB, barH);

    // Subtle row separator
    if (idx < displayRows.length - 1) {
      ctx.strokeStyle = 'rgba(31, 34, 41, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padX, y + rowH - 2);
      ctx.lineTo(w - padX, y + rowH - 2);
      ctx.stroke();
    }
  });

  drawFooter(
    ctx,
    w,
    h,
    padX,
    mode,
    minMinutes,
    'THIRD MAN  ·  GREEN INDICATES CATEGORY LEADER'
  );
}

export async function renderCardToCanvas(
  canvas: HTMLCanvasElement,
  payload: ExportCardPayload,
  aspect: CardAspectRatio
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const logicalW = aspect === '16:9' ? 1200 : 1080;
  const logicalH = aspect === '16:9' ? 675 : 1350;
  const dpr = 2; // 2x high-DPI crispness for X/Twitter uploads

  canvas.width = logicalW * dpr;
  canvas.height = logicalH * dpr;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);

  if (payload.kind === 'dossier') {
    renderDossierCard(ctx, logicalW, logicalH, payload);
  } else {
    renderVerdictCard(ctx, logicalW, logicalH, payload);
  }

  ctx.restore();
}

export function buildVerdictRows(
  playerA: Player,
  playerB: Player,
  metrics: MetricDefinition[],
  pctMapA: Record<string, number | null>,
  pctMapB: Record<string, number | null>,
  mode: StatMode
): { rows: VerdictComparisonRow[]; winsA: number; winsB: number; ties: number } {
  let winsA = 0;
  let winsB = 0;
  let ties = 0;

  const rows: VerdictComparisonRow[] = metrics.map((metric) => {
    const valA = getMetricValue(playerA, metric, mode);
    const valB = getMetricValue(playerB, metric, mode);
    const formattedA = formatMetricValue(valA, metric, mode);
    const formattedB = formatMetricValue(valB, metric, mode);
    const pctA = pctMapA[metric.id] ?? null;
    const pctB = pctMapB[metric.id] ?? null;

    let winner: 'A' | 'B' | 'tie' | 'none' = 'none';
    if (valA !== null && valB !== null) {
      const diff = Math.abs(valA - valB);
      if (diff < 1e-6) {
        winner = 'tie';
        ties++;
      } else if (metric.lowerIsBetter) {
        if (valA < valB) {
          winner = 'A';
          winsA++;
        } else {
          winner = 'B';
          winsB++;
        }
      } else {
        if (valA > valB) {
          winner = 'A';
          winsA++;
        } else {
          winner = 'B';
          winsB++;
        }
      }
    }

    return {
      metric,
      valA,
      valB,
      formattedA,
      formattedB,
      pctA,
      pctB,
      winner,
    };
  });

  return { rows, winsA, winsB, ties };
}
