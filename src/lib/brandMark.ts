export interface MannequinSpec {
  cx: number;
  topY: number;
  bottomY: number;
  headRx: number;
  headRy: number;
  neckY: number;
  neckHw: number;
  shoulderY: number;
  shoulderHw: number;
  ankleY: number;
  baseHw: number;
}

export const BRAND_LOGO_COLOR = '#F5D500';

/**
 * Three men stepping up left to right. The first two sit back in grey; the
 * third is the tallest and the only one in brand yellow, so the mark says
 * "third man" without the wordmark beside it.
 */
export const THREE_MEN_FIGURES: readonly MannequinSpec[] = [
  {
    cx: 4.45,
    topY: 10.6,
    bottomY: 21.5,
    headRx: 1.42,
    headRy: 1.46,
    neckY: 13.85,
    neckHw: 0.9,
    shoulderY: 14.5,
    shoulderHw: 2.45,
    ankleY: 19.4,
    baseHw: 1.5,
  },
  {
    cx: 10.95,
    topY: 6.7,
    bottomY: 21.5,
    headRx: 1.52,
    headRy: 1.56,
    neckY: 10.2,
    neckHw: 0.95,
    shoulderY: 10.9,
    shoulderHw: 2.7,
    ankleY: 19.0,
    baseHw: 1.62,
  },
  {
    cx: 18.35,
    topY: 2.0,
    bottomY: 21.5,
    headRx: 1.78,
    headRy: 1.84,
    neckY: 6.1,
    neckHw: 1.1,
    shoulderY: 6.9,
    shoulderHw: 3.3,
    ankleY: 18.5,
    baseHw: 1.95,
  },
];

/** Fill per figure, in the same order as THREE_MEN_FIGURES. */
export const THREE_MEN_FILLS: readonly string[] = ['#5F6068', '#B9BAC2', BRAND_LOGO_COLOR];

function fmt(n: number): string {
  return Number(n.toFixed(3)).toString();
}

export function buildMannequinSvgPath(f: MannequinSpec): string {
  const {
    cx,
    topY,
    bottomY,
    headRx,
    headRy,
    neckY,
    neckHw,
    shoulderY,
    shoulderHw,
    ankleY,
    baseHw,
  } = f;

  const headCy = topY + headRy;
  const cheekY = headCy + headRy * 0.25;
  const cheekHw = headRx * 0.96;

  const span = shoulderHw - neckHw;
  const rCorner = Math.min(0.82, span * 0.44);
  const shoulderDrop = rCorner * 1.15;
  const neckFlare = span * 0.34;

  const shoulderInnerHw = neckHw + neckFlare;
  const shoulderOuterFlatHw = shoulderHw - rCorner;
  const shoulderCornerBottomY = shoulderY + shoulderDrop;
  const torsoSpanY = ankleY - shoulderCornerBottomY;

  return [
    // Start at bottom-left of stand
    `M ${fmt(cx - baseHw)} ${fmt(bottomY)}`,
    // Straight left stand edge up to ankle
    `L ${fmt(cx - baseHw)} ${fmt(ankleY)}`,
    // Smooth torso flare up to left shoulder corner
    `C ${fmt(cx - baseHw)} ${fmt(ankleY - torsoSpanY * 0.28)}, ${fmt(cx - shoulderHw)} ${fmt(shoulderCornerBottomY + torsoSpanY * 0.42)}, ${fmt(cx - shoulderHw)} ${fmt(shoulderCornerBottomY)}`,
    // Rounded left shoulder top
    `C ${fmt(cx - shoulderHw)} ${fmt(shoulderY + rCorner * 0.32)}, ${fmt(cx - shoulderOuterFlatHw - rCorner * 0.32)} ${fmt(shoulderY)}, ${fmt(cx - shoulderOuterFlatHw)} ${fmt(shoulderY)}`,
    // Left shoulder shelf inward
    `L ${fmt(cx - shoulderInnerHw)} ${fmt(shoulderY)}`,
    // Concave neck curve into narrowest neck point
    `C ${fmt(cx - neckHw - neckFlare * 0.28)} ${fmt(shoulderY)}, ${fmt(cx - neckHw)} ${fmt(neckY + (shoulderY - neckY) * 0.38)}, ${fmt(cx - neckHw)} ${fmt(neckY)}`,
    // Flare from neck to lower-left cheek
    `C ${fmt(cx - neckHw)} ${fmt(neckY - (neckY - headCy) * 0.35)}, ${fmt(cx - headRx * 0.98)} ${fmt(headCy + headRy * 0.65)}, ${fmt(cx - cheekHw)} ${fmt(cheekY)}`,
    // Left half of head dome up to crown
    `C ${fmt(cx - headRx * 1.04)} ${fmt(topY + headRy * 0.45)}, ${fmt(cx - headRx * 0.55)} ${fmt(topY)}, ${fmt(cx)} ${fmt(topY)}`,
    // Right half of head dome down to lower-right cheek
    `C ${fmt(cx + headRx * 0.55)} ${fmt(topY)}, ${fmt(cx + headRx * 1.04)} ${fmt(topY + headRy * 0.45)}, ${fmt(cx + cheekHw)} ${fmt(cheekY)}`,
    // Right cheek down to narrowest neck point
    `C ${fmt(cx + headRx * 0.98)} ${fmt(headCy + headRy * 0.65)}, ${fmt(cx + neckHw)} ${fmt(neckY - (neckY - headCy) * 0.35)}, ${fmt(cx + neckHw)} ${fmt(neckY)}`,
    // Concave neck out onto right shoulder shelf
    `C ${fmt(cx + neckHw)} ${fmt(neckY + (shoulderY - neckY) * 0.38)}, ${fmt(cx + neckHw + neckFlare * 0.28)} ${fmt(shoulderY)}, ${fmt(cx + shoulderInnerHw)} ${fmt(shoulderY)}`,
    // Right shoulder shelf outward
    `L ${fmt(cx + shoulderOuterFlatHw)} ${fmt(shoulderY)}`,
    // Rounded right shoulder corner
    `C ${fmt(cx + shoulderOuterFlatHw + rCorner * 0.32)} ${fmt(shoulderY)}, ${fmt(cx + shoulderHw)} ${fmt(shoulderY + rCorner * 0.32)}, ${fmt(cx + shoulderHw)} ${fmt(shoulderCornerBottomY)}`,
    // Right torso taper down to ankle
    `C ${fmt(cx + shoulderHw)} ${fmt(shoulderCornerBottomY + torsoSpanY * 0.42)}, ${fmt(cx + baseHw)} ${fmt(ankleY - torsoSpanY * 0.28)}, ${fmt(cx + baseHw)} ${fmt(ankleY)}`,
    // Straight right stand edge down to baseline
    `L ${fmt(cx + baseHw)} ${fmt(bottomY)}`,
    'Z',
  ].join(' ');
}

export const THREE_MEN_PATHS: readonly string[] = THREE_MEN_FIGURES.map(buildMannequinSvgPath);

export interface WordmarkGlyph {
  x: number;
  d: string;
  /** True for the letters of "MAN", which carry the brand yellow. */
  accent?: boolean;
}

/**
 * The wordmark leans forward: each row is shifted right by this fraction of
 * its distance from the baseline. The viewbox is widened to hold the lean.
 */
export const WORDMARK_SLANT = 0.17;
export const WORDMARK_GLYPHS_WIDTH = 597;
export const WORDMARK_VIEWBOX_WIDTH = 615;
export const WORDMARK_VIEWBOX_HEIGHT = 100;

export const THIRD_MAN_WORDMARK_GLYPHS: readonly WordmarkGlyph[] = [
  // T
  {
    x: 0,
    d: 'M 0 0 L 66 0 L 66 26 L 55 26 L 55 15 L 42 15 L 42 87 L 49 87 L 49 100 L 17 100 L 17 87 L 24 87 L 24 15 L 11 15 L 11 26 L 0 26 Z',
  },
  // H
  {
    x: 73,
    d: 'M 0 0 L 30 0 L 30 13 L 24 13 L 24 42 L 44 42 L 44 13 L 38 13 L 38 0 L 68 0 L 68 13 L 62 13 L 62 87 L 68 87 L 68 100 L 38 100 L 38 87 L 44 87 L 44 58 L 24 58 L 24 87 L 30 87 L 30 100 L 0 100 L 0 87 L 6 87 L 6 13 L 0 13 Z',
  },
  // I
  {
    x: 150,
    d: 'M 0 0 L 34 0 L 34 13 L 26 13 L 26 87 L 34 87 L 34 100 L 0 100 L 0 87 L 8 87 L 8 13 L 0 13 Z',
  },
  // R
  {
    x: 193,
    d: 'M 0 0 L 51 0 L 62 11 L 62 43 L 52 53 L 49 53 L 61 87 L 67 87 L 67 100 L 39 100 L 39 87 L 44 87 L 33 55 L 24 55 L 24 87 L 30 87 L 30 100 L 0 100 L 0 87 L 6 87 L 6 13 L 0 13 Z M 24 14 L 24 41 L 41 41 L 46 36 L 46 19 L 41 14 Z',
  },
  // D
  {
    x: 269,
    d: 'M 0 0 L 51 0 L 64 13 L 64 87 L 51 100 L 0 100 L 0 87 L 6 87 L 6 13 L 0 13 Z M 24 14 L 24 86 L 40 86 L 46 80 L 46 20 L 40 14 Z',
  },
  // M
  {
    accent: true,
    x: 359,
    d: 'M 0 0 L 27 0 L 41 40 L 55 0 L 82 0 L 82 13 L 76 13 L 76 87 L 82 87 L 82 100 L 53 100 L 53 87 L 59 87 L 59 28 L 45 72 L 37 72 L 23 28 L 23 87 L 29 87 L 29 100 L 0 100 L 0 87 L 6 87 L 6 13 L 0 13 Z',
  },
  // A
  {
    accent: true,
    x: 450,
    d: 'M 18 0 L 50 0 L 62 12 L 62 87 L 68 87 L 68 100 L 38 100 L 38 87 L 44 87 L 44 68 L 24 68 L 24 87 L 30 87 L 30 100 L 0 100 L 0 87 L 6 87 L 6 12 Z M 24 17 L 24 53 L 44 53 L 44 17 L 41 14 L 27 14 Z',
  },
  // N
  {
    accent: true,
    x: 527,
    d: 'M 0 0 L 26 0 L 47 56 L 47 13 L 41 13 L 41 0 L 70 0 L 70 13 L 64 13 L 64 87 L 70 87 L 70 100 L 46 100 L 23 38 L 23 87 L 29 87 L 29 100 L 0 100 L 0 87 L 6 87 L 6 13 L 0 13 Z',
  },
];
