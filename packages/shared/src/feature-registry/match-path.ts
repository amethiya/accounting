import type { FeatureEntry, FeaturePortal } from './types.js';

function clean(path: string): string {
  const p = path.split('?')[0]?.split('#')[0] ?? '';
  return p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p || '/';
}

function routesOf(e: FeatureEntry): string[] {
  if (e.route === null) return [];
  return [e.route, ...(e.aliasRoutes ?? [])];
}

/**
 * Entry whose route is the best match for a pathname: exact first, then the longest segment-boundary prefix
 * (so `/sales/invoices/<id>` resolves to the invoices entry). Planned entries without a route never match.
 */
export function findFeatureForPath(entries: readonly FeatureEntry[], portal: FeaturePortal, pathname: string): FeatureEntry | undefined {
  const path = clean(pathname);
  let best: FeatureEntry | undefined;
  let bestLen = -1;
  for (const e of entries) {
    if (e.portal !== portal) continue;
    for (const raw of routesOf(e)) {
      const r = clean(raw);
      if (r === path) return e;
      const isPrefix = r === '/' ? false : path.startsWith(`${r}/`);
      if (isPrefix && r.length > bestLen) {
        best = e;
        bestLen = r.length;
      }
    }
  }
  return best;
}
