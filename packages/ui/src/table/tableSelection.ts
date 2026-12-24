/**
 * Tick boxes for the rows. The page owns the set, and clears it when its filters or page change. The box in the
 * header ticks every row on the page.
 */
export interface DataTableSelection<T> {
  /** Ids (from `getRowId`) of the selected rows. */
  selectedIds: ReadonlySet<string>;
  onSelectedIdsChange: (ids: Set<string>) => void;
  /** Rows for which this returns false get no tick box. Default: all rows can be ticked. */
  isRowSelectable?: (row: T) => boolean;
  /** What a screen reader calls one row's box, e.g. "Select transaction 05-04-2026 ₹34,000.00". */
  getRowLabel: (row: T) => string;
  /** The same for the box in the header. */
  selectAllLabel?: string;
}

export interface RowRef<T> {
  id: string;
  original: T;
}

export interface TableSelectionState<T> {
  canSelect: (row: RowRef<T>) => boolean;
  isSelected: (row: RowRef<T>) => boolean;
  /** No row on this page can be ticked. */
  none: boolean;
  all: boolean;
  some: boolean;
  toggle: (row: RowRef<T>, on: boolean) => void;
  togglePage: (on: boolean) => void;
}

/** Works out what is ticked on this page. */
export function tableSelection<T>(selection: DataTableSelection<T> | undefined, rows: readonly RowRef<T>[]): TableSelectionState<T> | null {
  if (!selection) return null;
  const { selectedIds, onSelectedIdsChange, isRowSelectable } = selection;
  const canSelect = (row: RowRef<T>) => !isRowSelectable || isRowSelectable(row.original);
  const ids = rows.filter(canSelect).map((row) => row.id);
  const ticked = ids.filter((id) => selectedIds.has(id)).length;

  function change(changed: string[], on: boolean) {
    const next = new Set(selectedIds);
    for (const id of changed) {
      if (on) next.add(id);
      else next.delete(id);
    }
    onSelectedIdsChange(next);
  }

  return {
    canSelect,
    isSelected: (row) => selectedIds.has(row.id),
    none: ids.length === 0,
    all: ids.length > 0 && ticked === ids.length,
    some: ticked > 0 && ticked < ids.length,
    toggle: (row, on) => change([row.id], on),
    togglePage: (on) => change(ids, on),
  };
}
