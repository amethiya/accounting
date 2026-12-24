import { assertBrand } from '@books/theme';
import type { Brand } from '@books/theme';

/**
 * Known local brand files, discovered from `./brands/*.json` — adding a white-label
 * partner is one JSON file in that folder and nothing else (HANDOFF §7.3, T-0311
 * addendum item 3). `packages/theme` ships no values; this portal owns its own
 * `brands/` folder, kept separate from the user portal's own (T-0311 WP-F).
 *
 * The admin portal is the platform operator's own tool, not the white-labelled
 * customer-facing product, so it ships only `default.json` today (T-0311 addendum
 * item 2 / open question #47) — the mechanism still supports adding more later with
 * no code change.
 *
 * TODO(phase-8): resolve the brand by request domain in production instead of
 * this env var, so each white-label partner's own domain serves its own brand.
 */
const BRAND_MODULES = import.meta.glob('./brands/*.json', { eager: true }) as Record<
  string,
  { default: unknown }
>;

const LOCAL_BRANDS: Record<string, unknown> = Object.fromEntries(
  Object.entries(BRAND_MODULES).map(([path, mod]) => {
    const key = path.replace(/^\.\/brands\//, '').replace(/\.json$/, '');
    return [key, mod.default];
  }),
);

/** Resolve and validate the active brand for this local build. Throws loudly
 * (per `assertBrand`) rather than rendering a half-styled app. */
export function resolveBrand(): Brand {
  const key = import.meta.env.VITE_DEFAULT_BRAND || 'default';
  const candidate = LOCAL_BRANDS[key];
  if (!candidate) {
    throw new Error(
      `Unknown brand "${key}" in VITE_DEFAULT_BRAND. Known brands: ${Object.keys(LOCAL_BRANDS).join(', ')}.`,
    );
  }
  assertBrand(candidate, key);
  return candidate;
}
