import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import type { ColumnDef, RowData } from "@tanstack/react-table";
import {
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  MoreVertical,
} from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { KeyboardEvent, ReactNode } from "react";

import { Button } from "./Button.js";
import { Checkbox } from "./Checkbox.js";
import { DataTableColumnChooser } from "./DataTableColumnChooser.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "./DropdownMenu.js";
import { Skeleton } from "./Skeleton.js";
import { cn } from "../lib/cn.js";
import { columnDefId } from "../lib/columnDefs.js";
import { useColumnPrefs } from "../lib/columnPrefs.js";
import { useDensity } from "../lib/density.js";
import type { Density } from "../lib/density.js";
import { useMediaQuery, BREAKPOINTS } from "../lib/useMediaQuery.js";
import { useUiText } from "../text/useUiText.js";

// Lets callers write `meta: { align, mobile, sortKey }` directly on a
// TanStack `ColumnDef<T>` without a separate column type of our own.
declare module "@tanstack/react-table" {
  // Merging with the upstream `ColumnMeta<TData, TValue>` declaration requires
  // identical type-parameter names (TS2428), so they can't be dropped or
  // renamed — `__unusedTypeParams` references both so this satisfies
  // `no-unused-vars` without a disable.
  interface ColumnMeta<TData extends RowData, TValue> {
    align?: "left" | "right";
    /** Where this column's value appears in the mobile card layout. */
    mobile?: "title" | "subtitle" | "detail" | "hidden";
    /** The server-side sort key this column corresponds to. Omit to make it unsortable. */
    sortKey?: string;
    /**
     * What the column holds. `money` and `number` imply right alignment, tabular figures and no
     * wrapping; `date` and `status` do not wrap. An explicit `align` wins.
     */
    kind?: "text" | "money" | "number" | "date" | "status";
    /** Whether the column chooser may hide it. Default true; the first column is never hideable. */
    hideable?: boolean;
    /** Name in the column chooser when `header` is not a plain string. */
    label?: string;
    /** Never set — exists only so `TData`/`TValue` are referenced (see the comment above this interface). */
    __unusedTypeParams?: readonly [TData, TValue];
  }
}

export interface SortState {
  key: string;
  dir: "asc" | "desc";
}

/**
 * Opt-in, controlled row selection. Selection is per rendered page: the header
 * checkbox toggles every selectable row currently in `data`. The caller owns
 * the state (and decides when to clear it, e.g. on filter or page change).
 */
export interface DataTableSelection<T> {
  /** Ids (from `getRowId`) of the selected rows. */
  selectedIds: ReadonlySet<string>;
  onSelectedIdsChange: (ids: Set<string>) => void;
  /** Rows for which this returns false render no checkbox and cannot be selected. Default: all. */
  isRowSelectable?: (row: T) => boolean;
  /** Accessible name for one row's checkbox, e.g. "Select transaction 05-04-2026 ₹34,000.00". */
  getRowLabel: (row: T) => string;
  /** Accessible name for the header (select-page) checkbox. Default: the dictionary's `dataTable.selectPage`. */
  selectAllLabel?: string;
}

export interface DataTableProps<T> {
  columns: ColumnDef<T, unknown>[];
  data: T[];
  loading?: boolean;
  sort: SortState | null;
  onSortChange: (sort: SortState | null) => void;
  onRowClick?: (row: T) => void;
  rowActions?: (row: T) => ReactNode;
  /** Shown when there are no rows. Defaults to the dictionary's `dataTable.empty`. */
  emptyState?: ReactNode;
  getRowId: (row: T) => string;
  rowClassName?: (row: T) => string | undefined;
  className?: string;
  /** Omit for a table with no selection column (the default). */
  selection?: DataTableSelection<T>;
  /** Identifies the table for stored column choices (`books:table:<tableId>:columns:v1`). */
  tableId?: string;
  /** Renders a "Columns" menu above the table. Needs `tableId`. Or place `DataTableColumnChooser` yourself. */
  columnChooser?: boolean;
  /**
   * A totals row. The table never sums: pass formatted values keyed by column id (money stays a
   * decimal string, summed with `sumMoney` by the caller). The label sits in the first visible column.
   */
  totals?: { label: ReactNode; cells: Partial<Record<string, ReactNode>> };
  /**
   * Height cap of the table's own scroll container. Default: a table with a `totals` row fits itself to the
   * room left in the viewport (so the sticky totals row stays on screen under a tall page header); any other
   * table uses `calc(100dvh - 240px)`. `fit` forces the self-fitting cap, `none` lets the page scroll.
   */
  maxHeight?: string | "none" | "fit";
  /** Keeps the first column (after any selection column) in view on horizontal scroll. */
  stickyFirstColumn?: boolean;
  /** Row height and type size. Default: `useDensity()`. */
  density?: Density;
}

const DEFAULT_MAX_HEIGHT = "calc(100dvh - 240px)";
// Room kept under a self-fitting table for a pagination bar and the page padding.
const FIT_BOTTOM_GAP = 88;
const FIT_MIN_HEIGHT = 280;
const SELECT_COL = "w-10 min-w-10 max-w-10";

function nextSort(current: SortState | null, key: string): SortState | null {
  if (!current || current.key !== key) return { key, dir: "asc" };
  if (current.dir === "asc") return { key, dir: "desc" };
  return null;
}

function ariaSortFor(
  current: SortState | null,
  key: string | undefined,
): "ascending" | "descending" | "none" | undefined {
  if (!key) return undefined;
  if (!current || current.key !== key) return "none";
  return current.dir === "asc" ? "ascending" : "descending";
}

const SKELETON_ROWS = 8;

type ColumnKind = "text" | "money" | "number" | "date" | "status";

function resolveAlign(
  meta: { align?: "left" | "right"; kind?: ColumnKind } | undefined,
): "left" | "right" {
  if (meta?.align) return meta.align;
  return meta?.kind === "money" || meta?.kind === "number" ? "right" : "left";
}

function headerAlignClass(align: "left" | "right"): string {
  return align === "right" ? "text-right" : "text-left";
}

function cellKindClass(
  meta: { align?: "left" | "right"; kind?: ColumnKind } | undefined,
): string {
  const align = resolveAlign(meta);
  const kind = meta?.kind;
  return cn(
    align === "right" ? "text-right" : "text-left",
    (kind === "money" || kind === "number" || align === "right") && "tabular-nums",
    (kind === "money" || kind === "number" || kind === "date" || kind === "status") &&
      "whitespace-nowrap",
  );
}

/**
 * A data grid built on TanStack Table (`manualSorting`/`manualPagination` — the
 * caller owns data fetching). Renders a real `<table>` at `md`+ and an
 * accessible card list below it.
 */
export function DataTable<T>({
  columns,
  data,
  loading = false,
  sort,
  onSortChange,
  onRowClick,
  rowActions,
  emptyState,
  getRowId,
  rowClassName,
  className,
  selection,
  tableId,
  columnChooser = false,
  totals,
  maxHeight: maxHeightProp,
  stickyFirstColumn = false,
  density: densityProp,
}: DataTableProps<T>) {
  const text = useUiText();
  const isDesktop = useMediaQuery(BREAKPOINTS.md);
  const contextDensity = useDensity();
  const density = densityProp ?? contextDensity;
  const compact = density === "compact";
  const { hidden } = useColumnPrefs(tableId);
  const fits = maxHeightProp === "fit" || (maxHeightProp === undefined && !!totals);
  const maxHeight = fits ? "fit" : (maxHeightProp ?? DEFAULT_MAX_HEIGHT);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [fitStyle, setFitStyle] = useState<CSSProperties | undefined>(undefined);

  useLayoutEffect(() => {
    if (!fits || !isDesktop) return;
    const fit = () => {
      const el = scrollRef.current;
      if (!el) return;
      const room = window.innerHeight - el.getBoundingClientRect().top - FIT_BOTTOM_GAP;
      setFitStyle({ maxHeight: `${Math.max(FIT_MIN_HEIGHT, Math.floor(room))}px` });
    };
    fit();
    window.addEventListener("resize", fit);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    const parent = scrollRef.current?.parentElement?.parentElement;
    if (observer && parent) observer.observe(parent);
    return () => {
      window.removeEventListener("resize", fit);
      observer?.disconnect();
    };
  }, [fits, isDesktop, loading]);

  // The first column can never be hidden, even by a stale stored choice.
  const firstColumnId = columns.length ? columnDefId(columns[0]!) : "";
  const columnVisibility = useMemo(() => {
    const out: Record<string, boolean> = {};
    for (const id of hidden) {
      if (id && id !== firstColumnId) out[id] = false;
    }
    return out;
  }, [hidden, firstColumnId]);

  const table = useReactTable({
    data,
    columns,
    getRowId: (row, index) => (data.length ? getRowId(row) : String(index)),
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    manualPagination: true,
    state: { columnVisibility },
  });

  const isEmpty = !loading && data.length === 0;
  const rows = table.getRowModel().rows;
  const headerGroups = table.getHeaderGroups();
  const visibleColumns = table.getVisibleLeafColumns();
  const columnCount =
    visibleColumns.length + (rowActions ? 1 : 0) + (selection ? 1 : 0);
  const showTotals = !!totals && !loading && !isEmpty;

  const selectableIds = selection
    ? rows
        .filter(
          (r) =>
            !selection.isRowSelectable || selection.isRowSelectable(r.original),
        )
        .map((r) => r.id)
    : [];
  const selectedOnPage = selection
    ? selectableIds.filter((id) => selection.selectedIds.has(id))
    : [];
  const allOnPage =
    selectableIds.length > 0 && selectedOnPage.length === selectableIds.length;
  const someOnPage = selectedOnPage.length > 0 && !allOnPage;

  function toggleRow(id: string, on: boolean) {
    if (!selection) return;
    const next = new Set(selection.selectedIds);
    if (on) next.add(id);
    else next.delete(id);
    selection.onSelectedIdsChange(next);
  }

  function togglePage(on: boolean) {
    if (!selection) return;
    const next = new Set(selection.selectedIds);
    for (const id of selectableIds) {
      if (on) next.add(id);
      else next.delete(id);
    }
    selection.onSelectedIdsChange(next);
  }

  function isSelectable(row: T): boolean {
    return (
      !!selection &&
      (!selection.isRowSelectable || selection.isRowSelectable(row))
    );
  }

  function handleRowKeyDown(event: KeyboardEvent<HTMLElement>, row: T) {
    if (!onRowClick) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onRowClick(row);
    }
  }

  const chooser =
    columnChooser && tableId ? (
      <div className="mb-2 flex justify-end">
        <DataTableColumnChooser tableId={tableId} columns={columns} />
      </div>
    ) : null;

  if (isDesktop) {
    const headH = compact ? "h-9" : "h-10";
    const rowH = compact ? "h-9" : "h-11";
    const padX = compact ? "px-3" : "px-4";
    const padY = compact ? "py-1" : "py-2";
    const bodyText = compact ? "text-sm" : "text-base";
    // With a selection column the sticky first data column sits right of it.
    const firstStickyLeft = selection ? "left-10" : "left-0";

    return (
      <div className={className}>
        {chooser}
        <div
          ref={scrollRef}
          className="w-full overflow-auto"
          style={
            maxHeight === "none"
              ? undefined
              : maxHeight === "fit"
                ? fitStyle
                : { maxHeight }
          }
        >
          <table
            className={cn(
              "w-full border-separate border-spacing-0",
              bodyText,
            )}
          >
            <thead>
              {headerGroups.map((headerGroup) => (
                <tr key={headerGroup.id}>
                  {selection ? (
                    <th
                      scope="col"
                      className={cn(
                        "sticky top-0 border-b border-border bg-surface-muted",
                        headH,
                        padX,
                        SELECT_COL,
                        stickyFirstColumn ? "left-0 z-30" : "z-20",
                      )}
                    >
                      <Checkbox
                        aria-label={
                          selection.selectAllLabel ?? text.dataTable.selectPage
                        }
                        checked={allOnPage}
                        indeterminate={someOnPage}
                        disabled={selectableIds.length === 0}
                        onChange={(e) => togglePage(e.target.checked)}
                      />
                    </th>
                  ) : null}
                  {headerGroup.headers.map((header, index) => {
                    const meta = header.column.columnDef.meta;
                    const sortKey = meta?.sortKey;
                    const alignment = resolveAlign(meta);
                    const align = headerAlignClass(alignment);
                    const stuck = stickyFirstColumn && index === 0;
                    return (
                      <th
                        key={header.id}
                        scope="col"
                        aria-sort={ariaSortFor(sort, sortKey)}
                        className={cn(
                          "sticky top-0 whitespace-nowrap border-b border-border bg-surface-muted text-xs font-medium uppercase tracking-wide text-text-muted",
                          headH,
                          padX,
                          align,
                          stuck ? cn(firstStickyLeft, "z-30") : "z-20",
                        )}
                      >
                        {sortKey ? (
                          <button
                            type="button"
                            onClick={() =>
                              onSortChange(nextSort(sort, sortKey))
                            }
                            className={cn(
                              "inline-flex items-center gap-1 uppercase tracking-wide focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                              alignment === "right" && "flex-row-reverse",
                            )}
                          >
                            {flexRender(
                              header.column.columnDef.header,
                              header.getContext(),
                            )}
                            {sort?.key === sortKey ? (
                              sort.dir === "asc" ? (
                                <ChevronUp
                                  aria-hidden="true"
                                  className="h-3.5 w-3.5"
                                />
                              ) : (
                                <ChevronDown
                                  aria-hidden="true"
                                  className="h-3.5 w-3.5"
                                />
                              )
                            ) : (
                              <ChevronsUpDown
                                aria-hidden="true"
                                className="h-3.5 w-3.5 text-text-subtle"
                              />
                            )}
                          </button>
                        ) : (
                          flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )
                        )}
                      </th>
                    );
                  })}
                  {rowActions ? (
                    <th
                      scope="col"
                      className={cn(
                        "sticky top-0 z-20 w-10 border-b border-border bg-surface-muted px-2",
                        headH,
                      )}
                    >
                      <span className="sr-only">{text.dataTable.actions}</span>
                    </th>
                  ) : null}
                </tr>
              ))}
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: SKELETON_ROWS }).map((_, i) => (
                  <tr key={i} className={rowH}>
                    {Array.from({ length: columnCount || 1 }).map((__, j) => (
                      <td
                        key={j}
                        className={cn("border-b border-border", padY, padX)}
                      >
                        <Skeleton className="h-4 w-full max-w-40" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : isEmpty ? (
                <tr>
                  <td colSpan={columnCount || 1} className={cn(padY, padX)}>
                    {emptyState ?? text.dataTable.empty}
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const selected = !!selection?.selectedIds.has(row.id);
                  return (
                    <tr
                      key={row.id}
                      tabIndex={onRowClick ? 0 : undefined}
                      aria-selected={selection ? selected : undefined}
                      onClick={
                        onRowClick ? () => onRowClick(row.original) : undefined
                      }
                      onKeyDown={
                        onRowClick
                          ? (e) => handleRowKeyDown(e, row.original)
                          : undefined
                      }
                      className={cn(
                        rowH,
                        selected
                          ? "bg-primary-subtle"
                          : "bg-surface hover:bg-surface-muted",
                        onRowClick &&
                          "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                        rowClassName?.(row.original),
                      )}
                    >
                      {selection ? (
                        <td
                          className={cn(
                            "border-b border-border", padY,
                            padX,
                            SELECT_COL,
                            stickyFirstColumn && "sticky left-0 z-10 bg-inherit",
                          )}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {isSelectable(row.original) ? (
                            <Checkbox
                              aria-label={selection.getRowLabel(row.original)}
                              checked={selected}
                              onChange={(e) =>
                                toggleRow(row.id, e.target.checked)
                              }
                            />
                          ) : null}
                        </td>
                      ) : null}
                      {row.getVisibleCells().map((cell, index) => (
                        <td
                          key={cell.id}
                          className={cn(
                            "border-b border-border text-text", padY,
                            padX,
                            cellKindClass(cell.column.columnDef.meta),
                            stickyFirstColumn &&
                              index === 0 &&
                              cn(firstStickyLeft, "sticky z-10 bg-inherit"),
                          )}
                        >
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext(),
                          )}
                        </td>
                      ))}
                      {rowActions ? (
                        <td
                          className={cn("border-b border-border px-2 text-right", padY)}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {rowActions(row.original)}
                        </td>
                      ) : null}
                    </tr>
                  );
                })
              )}
            </tbody>
            {showTotals && totals ? (
              <tfoot>
                <tr className={cn("font-semibold text-text", rowH)}>
                  {selection ? (
                    <td
                      className={cn(
                        "sticky bottom-0 z-10 border-t border-border-strong bg-surface-muted",
                        padX,
                        stickyFirstColumn && "left-0 z-20",
                      )}
                    />
                  ) : null}
                  {visibleColumns.map((col, index) => {
                    const content =
                      totals.cells[col.id] ??
                      (index === 0 ? totals.label : null);
                    const stuck = stickyFirstColumn && index === 0;
                    return (
                      <td
                        key={col.id}
                        className={cn(
                          "sticky bottom-0 border-t border-border-strong bg-surface-muted",
                          padY,
                          padX,
                          cellKindClass(col.columnDef.meta),
                          stuck ? cn(firstStickyLeft, "z-20") : "z-10",
                        )}
                      >
                        {content}
                      </td>
                    );
                  })}
                  {rowActions ? (
                    <td className="sticky bottom-0 z-10 border-t border-border-strong bg-surface-muted" />
                  ) : null}
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      </div>
    );
  }

  // Below `md`: an accessible card list.
  if (loading) {
    return (
      <div className={className}>
        {chooser}
        <ul className="flex flex-col gap-2">
          {Array.from({ length: SKELETON_ROWS }).map((_, i) => (
            <li
              key={i}
              className="rounded-md border border-border bg-surface p-4"
            >
              <Skeleton className="mb-2 h-4 w-1/2" />
              <Skeleton className="h-3 w-1/3" />
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (isEmpty) {
    return (
      <div className={className}>
        {chooser}
        {emptyState ?? text.dataTable.empty}
      </div>
    );
  }

  const totalsEntries =
    showTotals && totals
      ? visibleColumns
          .map((col) => ({
            id: col.id,
            header:
              col.columnDef.meta?.label ??
              (typeof col.columnDef.header === "string"
                ? col.columnDef.header
                : null),
            content: totals.cells[col.id],
          }))
          .filter((e) => e.content != null)
      : [];

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {chooser}
      {selection && selectableIds.length > 0 ? (
        <div className="rounded-md border border-border bg-surface-muted px-4 py-2">
          <Checkbox
            label={selection.selectAllLabel ?? text.dataTable.selectPage}
            checked={allOnPage}
            indeterminate={someOnPage}
            onChange={(e) => togglePage(e.target.checked)}
          />
        </div>
      ) : null}
      <ul className="flex flex-col gap-2">
        {rows.map((row) => {
          const cells = row.getVisibleCells();
          const titleCell = cells.find(
            (c) => c.column.columnDef.meta?.mobile === "title",
          );
          const subtitleCell = cells.find(
            (c) => c.column.columnDef.meta?.mobile === "subtitle",
          );
          const detailCells = cells.filter(
            (c) => c.column.columnDef.meta?.mobile === "detail",
          );
          const titleText = titleCell
            ? flexRender(
                titleCell.column.columnDef.cell,
                titleCell.getContext(),
              )
            : null;
          const selected = !!selection?.selectedIds.has(row.id);

          return (
            <li
              key={row.id}
              tabIndex={onRowClick ? 0 : undefined}
              onClick={onRowClick ? () => onRowClick(row.original) : undefined}
              onKeyDown={
                onRowClick
                  ? (e) => handleRowKeyDown(e, row.original)
                  : undefined
              }
              className={cn(
                "flex flex-col gap-2 rounded-md border border-border p-4",
                selected ? "bg-primary-subtle" : "bg-surface",
                onRowClick &&
                  "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                rowClassName?.(row.original),
              )}
            >
              <div className="flex items-start justify-between gap-2">
                {selection && isSelectable(row.original) ? (
                  <div className="pt-0.5" onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      aria-label={selection.getRowLabel(row.original)}
                      checked={selected}
                      onChange={(e) => toggleRow(row.id, e.target.checked)}
                    />
                  </div>
                ) : null}
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="font-medium text-text">{titleText}</div>
                  {subtitleCell ? (
                    <div className="text-sm text-text-muted">
                      {flexRender(
                        subtitleCell.column.columnDef.cell,
                        subtitleCell.getContext(),
                      )}
                    </div>
                  ) : null}
                </div>
                {rowActions ? (
                  <div onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={text.dataTable.moreActions(
                            titleText ? { title: String(titleText) } : {},
                          )}
                        >
                          <MoreVertical
                            aria-hidden="true"
                            className="h-4 w-4"
                          />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {rowActions(row.original)}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                ) : null}
              </div>
              {detailCells.length ? (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-border pt-2 text-sm">
                  {detailCells.map((cell) => (
                    <div key={cell.id} className="flex flex-col">
                      <dt className="text-xs text-text-muted">
                        {cell.column.columnDef.meta?.label ??
                          (typeof cell.column.columnDef.header === "string"
                            ? cell.column.columnDef.header
                            : null)}
                      </dt>
                      <dd
                        className={cn(
                          "text-text",
                          (cell.column.columnDef.meta?.kind === "money" ||
                            cell.column.columnDef.meta?.kind === "number") &&
                            "tabular-nums",
                        )}
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </li>
          );
        })}
      </ul>
      {showTotals && totals ? (
        <div className="flex flex-col gap-2 rounded-md border border-border-strong bg-surface-muted p-4 text-sm font-semibold text-text">
          <div>{totals.label}</div>
          {totalsEntries.length ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
              {totalsEntries.map((e) => (
                <div key={e.id} className="flex flex-col">
                  <dt className="text-xs font-medium text-text-muted">
                    {e.header}
                  </dt>
                  <dd className="tabular-nums">{e.content}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
