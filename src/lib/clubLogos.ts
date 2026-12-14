import boxes from '../data/clubLogoBoxes.json';
import local from '../data/clubLogos.json';
import { withBase } from './base';

/**
 * Club crests live in /public/logos; `src/data/clubLogos.json` maps a squad slug to its file.
 * Clubs without a bundled crest fall back to a kit-colour shield (see ClubBadge).
 */
const LOCAL = local as Record<string, { file: string }>;

export function clubSlug(squad: string): string {
  return squad
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getClubLogoUrl(squad: string): string | null {
  const hit = LOCAL[clubSlug(squad || '')];
  return hit ? withBase(`/logos/${hit.file}`) : null;
}

/** Where the visible crest sits inside its square file: [left, top, right, bottom] as fractions. */
const BOXES = boxes as unknown as Record<string, [number, number, number, number]>;

/**
 * A CSS transform that zooms past the file's own transparent margin, so every crest's visible
 * badge fills the box it is drawn in, whatever padding its file was saved with. Apply it to an
 * `object-contain` image in a square box. Bounds are measured by hand into clubLogoBoxes.json.
 */
export function clubLogoFit(squad: string): string | undefined {
  const box = BOXES[clubSlug(squad || '')];
  if (!box) return undefined;
  const [x0, y0, x1, y1] = box;
  const k = 1 / Math.max(x1 - x0, y1 - y0);
  if (!Number.isFinite(k) || k <= 1.01) return undefined;
  const dx = (0.5 - (x0 + x1) / 2) * k * 100;
  const dy = (0.5 - (y0 + y1) / 2) * k * 100;
  return `translate(${dx.toFixed(2)}%, ${dy.toFixed(2)}%) scale(${k.toFixed(3)})`;
}
