import type { Brand } from '@books/theme';
import { createContext, useContext } from 'react';

/**
 * Holds the brand that was already resolved and applied to the document before
 * React rendered (see app/providers/ThemeProvider.tsx). Lives in `shared` — not
 * `app` — so features/entities/pages can depend on it without breaking the FSD
 * import direction (HANDOFF §4.2): `app` is above `shared`, so `app` wires the
 * provider using this context, never the other way round.
 */
export const ThemeContext = createContext<Brand | null>(null);

/** Support contact and "Powered by" for the active brand (T-2311 D7). */
export interface BrandMeta {
  support: { email: string | null; phone: string | null; url: string | null };
  poweredBy: { visible: boolean; platformName: string };
  faviconUrl: string | null;
  /** The partner's own web address, when the look comes from the person's firm and not from the address (T-5601). */
  appUrl?: string | undefined;
}

/** Default: no support contact, no "Powered by" (fail closed). */
export const BrandMetaContext = createContext<BrandMeta>({
  support: { email: null, phone: null, url: null },
  poweredBy: { visible: false, platformName: '' },
  faviconUrl: null,
});

/** Read the active white-label brand (name, logo, colours, radius, font). */
export function useTheme(): Brand {
  const brand = useContext(ThemeContext);
  if (!brand) {
    throw new Error('useTheme() must be called within <ThemeProvider>.');
  }
  return brand;
}

/** Read the active brand's support details and "Powered by" setting. */
export function useBrandMeta(): BrandMeta {
  return useContext(BrandMetaContext);
}
