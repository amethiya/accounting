import { extname } from 'node:path';

/**
 * The client's file name without path segments or control characters, at most `max` characters. A long name is cut before
 * its extension, so the file still opens after a download. Falls back to `fallback` when nothing is left.
 */
export function cleanFileName(raw: string, fallback: string, max = 200): string {
  // eslint-disable-next-line no-control-regex
  const base = (raw.split(/[\\/]/).pop() ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (base === '' || base === '.' || base === '..') return fallback;
  if (base.length <= max) return base;
  const ext = extname(base).slice(0, 10);
  return base.slice(0, max - ext.length) + ext;
}
