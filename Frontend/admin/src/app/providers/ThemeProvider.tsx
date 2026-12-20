import type { Brand } from '@books/theme';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { BrandMetaContext, ThemeContext } from '../../shared/hooks/useTheme.js';
import type { BrandMeta } from '../../shared/hooks/useTheme.js';
import { getInstalledBrand, startBrandRefresh, subscribeBrand } from '../theme/loadRuntimeBrand.js';

interface ThemeProviderProps {
  brand: Brand;
  meta: BrandMeta;
  /** The host this portal asks the API about; drives live refresh. */
  host: string;
  children: ReactNode;
}

/** Makes the brand — already installed in main.tsx before first paint — available to the tree via
 * `useTheme()` / `useBrandMeta()`, and follows runtime changes (T-2312 D3) in place, without a reload. */
export function ThemeProvider({ brand: initialBrand, meta: initialMeta, host, children }: ThemeProviderProps) {
  const [state, setState] = useState({ brand: initialBrand, meta: initialMeta });

  useEffect(() => {
    const unsubscribe = subscribeBrand((next) => setState({ brand: next.brand, meta: next.meta }));
    // A brand change may have landed after render but before this subscription (lost notification).
    const current = getInstalledBrand();
    if (current && current.brand !== initialBrand) setState({ brand: current.brand, meta: current.meta });
    const stop = startBrandRefresh(host);
    return () => {
      unsubscribe();
      stop();
    };
  }, [host]);

  return (
    <ThemeContext.Provider value={state.brand}>
      <BrandMetaContext.Provider value={state.meta}>{children}</BrandMetaContext.Provider>
    </ThemeContext.Provider>
  );
}
