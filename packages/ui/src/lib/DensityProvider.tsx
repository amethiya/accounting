import type { ReactNode } from 'react';

import { DensityContext } from './density.js';
import type { Density } from './density.js';

export interface DensityProviderProps {
  value: Density;
  children?: ReactNode;
}

/** Sets the row and card density for every table below it (Q-UI-02 A). The shell owns the switch. */
export function DensityProvider({ value, children }: DensityProviderProps) {
  return <DensityContext.Provider value={value}>{children}</DensityContext.Provider>;
}
