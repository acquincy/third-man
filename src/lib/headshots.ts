import available from '../data/headshots.json';
import { withBase } from './base';

/**
 * Player headshots live in /public/headshots as `<name-slug>--<squad-slug>.webp`.
 * `src/data/headshots.json` lists the keys that have a file, so the UI never
 * requests an image that doesn't exist. Regenerate both with
 * `node scripts/headshots/build.mjs` after re-scraping.
 */
const AVAILABLE = new Set<string>(available as string[]);

function slug(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function headshotKey(name: string, squad: string): string {
  return `${slug(name)}--${slug(squad)}`;
}

export function getHeadshotUrl(name: string, squad: string): string | null {
  const key = headshotKey(name, squad);
  return AVAILABLE.has(key) ? withBase(`/headshots/${key}.webp`) : null;
}

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

/** Decoded image for canvas drawing; resolves null when missing or broken. */
export function loadHeadshotImage(url: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!url || typeof Image === 'undefined') return Promise.resolve(null);
  let pending = imageCache.get(url);
  if (!pending) {
    pending = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous'; // Supabase Storage sends CORS headers; keeps the canvas exportable
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    imageCache.set(url, pending);
  }
  return pending;
}
