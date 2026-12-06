import local from '../data/clubLogos.json';
import { withBase } from './base';

/**
 * Club crests live in /public/logos; `src/data/clubLogos.json` maps a squad slug
 * to its file. Supabase Storage URLs (registered by the repository via
 * `setClubLogoUrls`) cover clubs that have no bundled file.
 */
const LOCAL = local as Record<string, { file: string }>;
let remote: Record<string, string> = {};

export function clubSlug(squad: string): string {
  return squad
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getClubLogoUrl(squad: string): string | null {
  const slug = clubSlug(squad || '');
  const hit = LOCAL[slug];
  if (hit) return withBase(`/logos/${hit.file}`);
  return remote[slug] ?? null;
}

/** Keyed by club slug. */
export function setClubLogoUrls(urls: Record<string, string>): void {
  remote = { ...urls };
}
