import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** True when both Supabase env vars are set; the app falls back to the CSV otherwise. */
export const isSupabaseConfigured = Boolean(url && anonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url!, anonKey!)
  : null;

const MEDIA_BUCKET = 'media';

/** Public URL for an object in the "media" Storage bucket, or null without Supabase. */
export function mediaUrl(objectPath: string | null | undefined): string | null {
  if (!url || !objectPath) return null;
  return `${url.replace(/\/$/, '')}/storage/v1/object/public/${MEDIA_BUCKET}/${objectPath}`;
}
