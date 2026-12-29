import { getCoreRowModel, useReactTable } from '@tanstack/react-table';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';
import type { ReactNode } from 'react';

import { Pagination } from './Pagination.js';
import type { TablePaginationConfig } from './Pagination.js';
import type { SortState } from './sorting.js';
import { TableCards, TableLoadingCards } from './TableCards.js';
import type { TableTotals } from './TableCards.js';
import { TableColumnChooser } from './TableColumnChooser.js';
import { TableGrid } from './TableGrid.js';
import { hasPages } from './tablePages.js';
import { tableSelection } from './tableSelection.js';
import type { DataTableSelection } from './tableSelection.js';
import { TableToolbar } from './TableToolbar.js';
import type { TableFilterConfig, TableSearchConfig } from './TableToolbar.js';
import { cn } from '../lib/cn.js';
import { columnDefId } from '../lib/columnDefs.js';
import { useColumnPrefs } from '../lib/columnPrefs.js';
import type { Density } from '../lib/density.js';
import { BREAKPOINTS, useMediaQuery } from '../lib/useMediaQuery.js';
import { useUiText } from '../text/useUiText.js';

export interface DataTableProps<T> {
  /** One entry per column: its title, how to draw a value, and `meta` (what it holds, sorting, its place on a phone). */
  columns: ColumnDef<T, unknown>[];
  data: T[];
  getRowId: (row: T) => string;
  loading?: boolean;
  /** Dims the rows while the next ones load. */
  refreshing?: boolean | undefined;
  /** Takes the place of the rows when loading failed. Search and filters stay, so the person can try something else. */
  error?: ReactNode;
  /** Shown when there are no rows. */
  emptyState?: ReactNode;

  // Above the table. Leave one out, or set `enabled: false`, and it is not there.
  search?: TableSearchConfig | undefined;
  filters?: TableFilterConfig | undefined;
  /** "128 invoices", already worded. */
  resultCount?: ReactNode;
  /** Extra controls after the Filters button, such as a switch between lists. */
  toolbarStart?: ReactNode;
  /** Extra controls at the right end, such as Export. */
  toolbarEnd?: ReactNode;
  /** Sits between the toolbar and the rows, such as what to do with the ticked rows. */
  notice?: ReactNode;
  /** Names the table, so the browser remembers which columns were hidden. */
  tableId?: string;
  /** Adds the Columns menu. Needs `tableId`. */
  columnChooser?: boolean;

  // At the foot of the table, inside its card.
  pagination?: TablePaginationConfig | undefined;

  sort?: SortState | null;
  onSortChange?: (sort: SortState | null) => void;
  onRowClick?: (row: T) => void;
  /** Buttons at the end of a row; menu items on a phone card. */
  rowActions?: (row: T) => ReactNode;
  rowClassName?: (row: T) => string | undefined;
  /** Leave out for a table without tick boxes. */
  selection?: DataTableSelection<T>;
  /** A totals row. The table never adds up: pass the figures ready to show. */
  totals?: TableTotals;

  /** See `Table`. Default: `fit` with a totals row, else most of the window. */
  maxHeight?: string;
  /** Keeps the first column in view on a sideways scroll. */
  stickyFirstColumn?: boolean;
  density?: Density;
  className?: string;
}

/** The settings that differ from page to page; a table shared by several pages takes these and passes them on. */
export type TableControls = Pick<
  DataTableProps<never>,
  'search' | 'filters' | 'resultCount' | 'toolbarStart' | 'toolbarEnd' | 'notice' | 'pagination' | 'refreshing' | 'error' | 'emptyState'
>;

/**
 * The one table of both portals: toolbar on top, rows in the middle, pages at the foot of the same card, each switched on by its
 * setting. The page fetches the rows and holds the state; `useLocalTable` does both for a short list. How to use
 * it, with examples: `packages/ui/src/table/README.md`.
 */
export function DataTable<T>({
  columns,
  data,
  getRowId,
  loading = false,
  refreshing = false,
  error,
  emptyState,
  search,
  filters,
  resultCount,
  toolbarStart,
  toolbarEnd,
  notice,
  tableId,
  columnChooser = false,
  pagination,
  sort,
  onSortChange,
  onRowClick,
  rowActions,
  rowClassName,
  selection,
  totals,
  maxHeight,
  stickyFirstColumn = false,
  density,
  className,
}: DataTableProps<T>) {
  const text = useUiText();
  const isDesktop = useMediaQuery(BREAKPOINTS.md);
  const { hidden } = useColumnPrefs(tableId);

  // The first column can never be hidden, even by an old stored choice.
  const firstColumnId = columns[0] ? columnDefId(columns[0]) : '';
  const columnVisibility = useMemo(
    () => Object.fromEntries(hidden.filter((id) => id && id !== firstColumnId).map((id) => [id, false])),
    [hidden, firstColumnId],
  );

  const table = useReactTable({
    data,
    columns,
    getRowId: (row, index) => (data.length ? getRowId(row) : String(index)),
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    manualPagination: true,
    state: { columnVisibility },
  });

  const rows = table.getRowModel().rows;
  const isEmpty = !loading && rows.length === 0;
  const empty = emptyState ?? text.dataTable.empty;
  const parts = {
    rows,
    columns: table.getVisibleLeafColumns(),
    selection: tableSelection(selection, rows),
    selectionConfig: selection,
    onRowClick,
    rowActions,
    rowClassName,
    totals: loading || isEmpty ? undefined : totals,
  };

  const chooser = columnChooser && tableId ? <TableColumnChooser tableId={tableId} columns={columns} /> : null;

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      <TableToolbar
        search={search}
        filters={filters}
        start={toolbarStart}
        resultCount={resultCount}
        end={
          toolbarEnd || chooser ? (
            <>
              {toolbarEnd}
              {chooser}
            </>
          ) : null
        }
      />
      {notice}
      {error ? (
        error
      ) : (
        <div className={cn('transition-opacity duration-fast ease-standard', refreshing && 'opacity-60')} aria-busy={loading || refreshing}>
          {isDesktop ? (
            <TableGrid
              {...parts}
              headerGroups={table.getHeaderGroups()}
              loading={loading}
              empty={empty}
              sort={sort}
              onSortChange={onSortChange}
              stickyFirstColumn={stickyFirstColumn}
              maxHeight={maxHeight ?? (totals ? 'fit' : undefined)}
              density={density}
              pagination={pagination}
            />
          ) : loading ? (
            <TableLoadingCards />
          ) : isEmpty ? (
            <div>{empty}</div>
          ) : (
            <TableCards {...parts} />
          )}
          {!isDesktop && hasPages(pagination) ? (
            <Pagination {...pagination} className="mt-3 rounded-xl border border-primary-edge bg-surface p-3" />
          ) : null}
        </div>
      )}
    </div>
  );
}
