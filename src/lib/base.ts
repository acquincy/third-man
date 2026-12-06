/**
 * The site can be served from a sub-folder (GitHub Pages serves it at
 * /<repo>/). Vite exposes that folder as BASE_URL; routes and public-file
 * URLs in the app are written root-relative and pass through these helpers.
 */
const BASE = import.meta.env.BASE_URL.replace(/\/+$/, ''); // '' or '/third-man'

/** Root-relative app path -> real address under the deploy folder. */
export function withBase(path: string): string {
  return `${BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

/** Browser pathname -> root-relative app path. */
export function stripBase(pathname: string): string {
  if (BASE && pathname.toLowerCase().startsWith(BASE.toLowerCase())) {
    const rest = pathname.slice(BASE.length);
    if (rest === '' || rest.startsWith('/')) return rest || '/';
  }
  return pathname;
}

/** Current address as a root-relative app path. */
export function appPathname(): string {
  return stripBase(window.location.pathname);
}
