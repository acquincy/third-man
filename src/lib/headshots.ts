import { withBase } from './base';

/**
 * Player headshots live in /public/headshots as `<fotmob id>.webp`. The data index says which
 * players have one, so the UI never requests an image that doesn't exist.
 */
export function headshotUrlFor(fotmobId: number, hasHeadshot: boolean): string | null {
  return hasHeadshot ? withBase(`/headshots/${fotmobId}.webp`) : null;
}

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

/** Decoded image for canvas drawing; resolves null when missing or broken. */
export function loadHeadshotImage(url: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!url || typeof Image === 'undefined') return Promise.resolve(null);
  let pending = imageCache.get(url);
  if (!pending) {
    pending = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous'; // keeps the canvas exportable if images ever move to a CDN
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    imageCache.set(url, pending);
  }
  return pending;
}
