import type { Locale } from '../config/routes.js';
import type en from './locales/en/index.js';

export type Bundle = typeof en;

/** Each language is its own chunk; a visitor downloads only the one they read. */
export async function loadBundle(locale: Locale): Promise<Bundle> {
  return locale === 'hi' ? (await import('./locales/hi/index.js')).default : (await import('./locales/en/index.js')).default;
}
