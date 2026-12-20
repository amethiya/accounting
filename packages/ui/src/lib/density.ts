import { createContext, useContext } from 'react';

export type Density = 'compact' | 'comfortable';

export const DensityContext = createContext<Density>('comfortable');

/** The current density; `comfortable` when no provider is mounted. */
export function useDensity(): Density {
  return useContext(DensityContext);
}
