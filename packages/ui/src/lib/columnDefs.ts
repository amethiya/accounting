import type { ColumnDef } from '@tanstack/react-table';

export interface ChooserColumn {
  id: string;
  label: string;
  hideable: boolean;
}

/** Column id as TanStack derives it: explicit `id`, else `accessorKey` with dots replaced. */
export function columnDefId<T>(def: ColumnDef<T, unknown>): string {
  if (def.id) return def.id;
  const key = (def as { accessorKey?: string }).accessorKey;
  return key ? key.replace(/\./g, '_') : '';
}

/** What the chooser lists. The first column is never hideable. */
export function chooserColumns<T>(columns: ColumnDef<T, unknown>[]): ChooserColumn[] {
  return columns.map((def, index) => {
    const id = columnDefId(def);
    const label = def.meta?.label ?? (typeof def.header === 'string' ? def.header : id);
    return { id, label, hideable: index > 0 && def.meta?.hideable !== false };
  });
}
