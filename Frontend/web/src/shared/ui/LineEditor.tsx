import { Button } from '@books/ui';
import { Plus, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';

import { useAppTranslation } from '../i18n/index.js';

export interface LineColumn<R> {
  key: string;
  label: string;
  /** Tailwind width of the column from the md breakpoint up. */
  width?: string | undefined;
  /** The cell's control. `label` names it for screen readers; `error` is the message for `path.index.key`. */
  render: (row: R, set: (patch: Partial<R>) => void, label: string, error: string | undefined) => ReactNode;
}

export interface LineEditorProps<R> {
  title: string;
  rows: R[];
  onChange: (rows: R[]) => void;
  newRow: () => R;
  columns: LineColumn<R>[];
  /** The field name of the list in the request, used to find each cell's error. */
  path: string;
  errorOf: (path: string) => string | undefined;
  readOnly?: boolean | undefined;
  footer?: ReactNode;
}

/** Rows of a small document (items wanted, materials, order lines): one stacked card per row on phones, a grid above. */
export function LineEditor<R extends object>({ title, rows, onChange, newRow, columns, path, errorOf, readOnly, footer }: LineEditorProps<R>) {
  const { t } = useAppTranslation('common');
  const listError = errorOf(path);
  return (
    <section className="flex flex-col gap-3" aria-label={title}>
      <h3 className="text-sm font-semibold text-text">{title}</h3>
      {rows.map((row, index) => (
        // Rows have no identity of their own until saved, so their place is their key.
        <div key={index} className="flex flex-col gap-3 rounded-md border border-border p-3 md:flex-row md:items-start">
          {columns.map((c) => {
            const error = errorOf(`${path}.${index}.${c.key}`);
            return (
              <div key={c.key} className={`flex min-w-0 flex-col gap-1 ${c.width ?? 'md:flex-1'}`}>
                <span className="text-xs text-text-muted">{c.label}</span>
                {c.render(row, (patch) => onChange(rows.map((r, i) => (i === index ? { ...r, ...patch } : r))), `${c.label} ${index + 1}`, error)}
                {error ? <span className="text-xs text-danger">{error}</span> : null}
              </div>
            );
          })}
          {readOnly ? null : (
            <Button type="button" variant="ghost" size="icon" className="self-end md:mt-5 md:self-start" aria-label={`${t('record.removeRow')} ${index + 1}`} onClick={() => onChange(rows.filter((_, i) => i !== index))}>
              <Trash2 aria-hidden="true" className="h-4 w-4" />
            </Button>
          )}
        </div>
      ))}
      {listError ? <p className="text-sm text-danger">{listError}</p> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {readOnly ? null : (
          <Button type="button" variant="secondary" size="sm" onClick={() => onChange([...rows, newRow()])}>
            <Plus aria-hidden="true" className="h-4 w-4" />
            {t('record.addRow')}
          </Button>
        )}
        {footer}
      </div>
    </section>
  );
}
