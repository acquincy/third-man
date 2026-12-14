import ids from '../data/compLogos.json';
import { withBase } from './base';

const HAVE = new Set<number>(ids as number[]);

/**
 * The logo file for a competition, by its id in the data (a league, the Champions League, a cup),
 * or undefined when the project holds none for it. The files are the white-on-dark versions.
 */
export function compLogoUrl(compId: number | undefined): string | undefined {
  if (compId === undefined || !HAVE.has(compId)) return undefined;
  return withBase(`/logos/competitions/${compId}.png`);
}
