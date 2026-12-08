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
