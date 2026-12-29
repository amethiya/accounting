import { createContext, useContext } from 'react';

import { useDensity } from '../lib/density.js';
import type { Density } from '../lib/density.js';

/** Set by `Table`, read by its rows and cells, so nobody passes the row height around. */
export const TableDensityContext = createContext<Density | null>(null);

export interface TableSizes {
  row: string;
  head: string;
  padX: string;
  padY: string;
  text: string;
}

const SIZES: Record<Density, TableSizes> = {
  compact: { row: 'h-9', head: 'h-9', padX: 'px-3', padY: 'py-1', text: 'text-sm' },
  comfortable: { row: 'h-[3.25rem]', head: 'h-12', padX: 'px-4', padY: 'py-2', text: 'text-md' },
};

export function useTableSizes(): TableSizes {
  const fallback = useDensity();
  return SIZES[useContext(TableDensityContext) ?? fallback];
}

/** Keeps a cell in view while the table scrolls sideways. `second` sits right of the tick-box column. */
export type StickyColumn = 'first' | 'second';
export const STICKY_LEFT: Record<StickyColumn, string> = { first: 'left-0', second: 'left-10' };
