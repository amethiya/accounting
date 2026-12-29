import { useContext } from 'react';
import type { ComponentPropsWithoutRef } from 'react';

import { Pagination } from './Pagination.js';
import type { TablePaginationConfig } from './Pagination.js';
import { TableDensityContext, useTableSizes } from './tableContext.js';
import { hasPages } from './tablePages.js';
import { useFitHeight } from './useFitHeight.js';
import { cn } from '../lib/cn.js';
import type { Density } from '../lib/density.js';
import { useDensity } from '../lib/density.js';
import { InsideFrameContext } from '../lib/pageFrame.js';

const DEFAULT_MAX_HEIGHT = 'calc(100dvh - 240px)';

export interface TableProps extends ComponentPropsWithoutRef<'table'> {
  /**
   * How tall the box may grow before its rows scroll: a CSS length, `fit` (the room left in the window) or
   * `none` (the page scrolls). Default: most of the window.
   */
  maxHeight?: string | undefined;
  /** Row height and type size. Default: the app's setting. */
  density?: Density | undefined;
  /** Leaves out the card around the table, for one that already sits in a card or a dialog. */
  bare?: boolean | undefined;
  /** Puts the pages bar at the foot of the card, under the rows. It stays in place while the rows scroll. */
  pagination?: TablePaginationConfig | undefined;
}

/**
 * The outer box and `<table>`. Fill it with `TableHeader`, `TableBody` and `TableFooter`. A plain list
 * needs only `DataTable`, which puts all the parts together; use the parts for a table of an unusual shape.
 */
export function Table({ maxHeight = DEFAULT_MAX_HEIGHT, density, bare = false, pagination, className, children, ...props }: TableProps) {
  const appDensity = useDensity();
  const inCard = useContext(InsideFrameContext);
  const fit = useFitHeight(maxHeight === 'fit');
  const style = maxHeight === 'fit' ? fit.style : maxHeight === 'none' ? undefined : { maxHeight };

  return (
    <TableDensityContext.Provider value={density ?? appDensity}>
      <div className={cn('w-full overflow-hidden', !bare && 'rounded-xl border border-primary-edge bg-surface', !bare && !inCard && 'shadow-tinted')}>
        <div ref={fit.ref} className="w-full overflow-auto" style={style}>
          <TableElement className={className} {...props}>
            {children}
          </TableElement>
        </div>
        {hasPages(pagination) ? <Pagination {...pagination} className="border-t border-primary-edge bg-surface px-4 py-2.5" /> : null}
      </div>
    </TableDensityContext.Provider>
  );
}

function TableElement({ className, ...props }: ComponentPropsWithoutRef<'table'>) {
  const sizes = useTableSizes();
  return <table className={cn('w-full border-separate border-spacing-0', sizes.text, className)} {...props} />;
}
