/**
 * Club logo files carry very different amounts of transparent padding, so the
 * same box shows one crest large and another small. These helpers find the
 * visible part of a logo (its alpha bounding box) so crests can be scaled by
 * what you actually see.
 */

/** Visible area as fractions of the image: x, y, width, height in 0..1. */
export interface CrestBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

const FULL: CrestBounds = { x: 0, y: 0, w: 1, h: 1 };
const SAMPLE = 128;

/** Bounding box of pixels that are not (nearly) transparent. */
export function measureCrestBounds(img: HTMLImageElement): CrestBounds {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = SAMPLE;
    canvas.height = SAMPLE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return FULL;
    // Fit the logo into the sample square the way object-contain would.
    const nw = img.naturalWidth || SAMPLE;
    const nh = img.naturalHeight || SAMPLE;
    const s = Math.min(SAMPLE / nw, SAMPLE / nh);
    const dw = nw * s;
    const dh = nh * s;
    const ox = (SAMPLE - dw) / 2;
    const oy = (SAMPLE - dh) / 2;
    ctx.drawImage(img, ox, oy, dw, dh);
    const { data } = ctx.getImageData(0, 0, SAMPLE, SAMPLE);
    let minX = SAMPLE;
    let minY = SAMPLE;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < SAMPLE; y++) {
      for (let x = 0; x < SAMPLE; x++) {
        if (data[(y * SAMPLE + x) * 4 + 3] > 24) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return FULL;
    return {
      x: minX / SAMPLE,
      y: minY / SAMPLE,
      w: (maxX - minX + 1) / SAMPLE,
      h: (maxY - minY + 1) / SAMPLE,
    };
  } catch {
    return FULL; // tainted canvas or decode trouble: fall back to the whole image
  }
}

const cache = new Map<string, Promise<CrestBounds>>();

/** Loads the logo once and measures it; cached per URL. */
export function loadCrestBounds(url: string): Promise<CrestBounds> {
  let pending = cache.get(url);
  if (!pending) {
    pending = new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(measureCrestBounds(img));
      img.onerror = () => resolve(FULL);
      img.src = url;
    });
    cache.set(url, pending);
  }
  return pending;
}
