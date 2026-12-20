import type { AuditDiffRow } from '@books/shared';

import { useAuditLabels } from './labels.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { cn } from '../../../shared/ui/index.js';

/**
 * Field / Before / After (D4). Removed values use the danger tokens, added values the success tokens. Values are shown exactly as the
 * server recorded them; `valuesWithheld` rows show "Value not shown".
 */
export function AuditDiffTable({ rows }: { rows: readonly AuditDiffRow[] }) {
  const { t } = useAppTranslation('audit');
  const labels = useAuditLabels();
  const empty = t('diff.empty');
  const notShown = t('diff.notShown');

  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full table-fixed border-collapse text-sm">
        <caption className="sr-only">{t('diff.caption')}</caption>
        <thead className="bg-surface-muted text-left text-xs font-medium uppercase tracking-wide text-text-muted">
          <tr>
            <th scope="col" className="w-1/3 px-3 py-2">{t('diff.field')}</th>
            <th scope="col" className="w-1/3 px-3 py-2">{t('diff.before')}</th>
            <th scope="col" className="w-1/3 px-3 py-2">{t('diff.after')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row, index) => {
            const hasBefore = row.change === 'changed' || row.change === 'removed';
            const hasAfter = row.change === 'changed' || row.change === 'added';
            return (
              <tr key={`${row.field}-${index}`} className="align-top">
                <th scope="row" className="break-words px-3 py-2 text-left font-medium text-text" title={row.field}>
                  {labels.field(row.field)}
                </th>
                {row.valuesWithheld ? (
                  <td colSpan={2} className="px-3 py-2 italic text-text-muted">{notShown}</td>
                ) : row.change === 'value' ? (
                  <td colSpan={2} className="whitespace-pre-wrap break-words px-3 py-2 text-text">{row.to ?? row.from ?? empty}</td>
                ) : (
                  <>
                    <td className={cn('whitespace-pre-wrap break-words px-3 py-2', hasBefore ? 'bg-danger-subtle text-danger line-through' : 'text-text-muted')}>
                      {hasBefore ? (row.from ?? empty) : empty}
                    </td>
                    <td className={cn('whitespace-pre-wrap break-words px-3 py-2', hasAfter ? 'bg-success-subtle text-success' : 'text-text-muted')}>
                      {hasAfter ? (row.to ?? empty) : empty}
                    </td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
