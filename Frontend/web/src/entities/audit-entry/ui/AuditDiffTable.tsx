import type { AuditDiffRow } from '@books/shared';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { cn, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '../../../shared/ui/index.js';
import { useAuditLabels } from '../lib/labels.js';

export interface AuditDiffTableProps {
  rows: readonly AuditDiffRow[];
}

/**
 * Field / Before / After (D4). Removed values are struck through in the danger tokens, added values use the
 * success tokens. Values are shown exactly as the server recorded them (D8); long values wrap.
 */
export function AuditDiffTable({ rows }: AuditDiffTableProps) {
  const { t } = useAppTranslation('audit');
  const labels = useAuditLabels();
  const empty = t('diff.empty');
  const notRecorded = t('diff.notRecorded');

  return (
    <Table maxHeight="none" className="table-fixed">
      <caption className="sr-only">{t('diff.caption')}</caption>
      <TableHeader>
        <tr>
          <TableColumn className="w-1/3">{t('diff.field')}</TableColumn>
          <TableColumn className="w-1/3">{t('diff.before')}</TableColumn>
          <TableColumn className="w-1/3">{t('diff.after')}</TableColumn>
        </tr>
      </TableHeader>
      <TableBody>
        {rows.map((row, index) => {
          const hasBefore = row.change === 'changed' || row.change === 'removed';
          const hasAfter = row.change === 'changed' || row.change === 'added';
          return (
            <TableRow key={`${row.field}-${index}`} className="align-top">
              <TableCell rowHeader title={row.field} className="break-words font-medium">
                {labels.field(row.field)}
              </TableCell>
              {row.valuesWithheld ? (
                <TableCell colSpan={2} className="italic text-text-muted">{notRecorded}</TableCell>
              ) : row.change === 'value' ? (
                <TableCell colSpan={2} className="whitespace-pre-wrap break-words">{row.to ?? row.from ?? empty}</TableCell>
              ) : (
                <>
                  <TableCell className={cn('whitespace-pre-wrap break-words', hasBefore ? 'bg-danger-subtle text-danger line-through' : 'text-text-muted')}>
                    {hasBefore ? (row.from ?? empty) : empty}
                  </TableCell>
                  <TableCell className={cn('whitespace-pre-wrap break-words', hasAfter ? 'bg-success-subtle text-success' : 'text-text-muted')}>
                    {hasAfter ? (row.to ?? empty) : empty}
                  </TableCell>
                </>
              )}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
