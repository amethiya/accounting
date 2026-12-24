import { useStatementTranslation } from '../../../shared/i18n/index.js';
import { cn, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '../../../shared/ui/index.js';
import type { MappingCandidate, MappingFieldKey, MappingFormState } from '../model/mappingForm.js';

const SEPARATE_FIELDS: MappingFieldKey[] = ['date', 'narration', 'reference', 'debit', 'credit', 'balance'];
const SINGLE_FIELDS: MappingFieldKey[] = ['date', 'narration', 'reference', 'amount', 'drCr', 'balance'];

export interface MappingPreviewProps {
  candidate: MappingCandidate | undefined;
  sampleRows: readonly (readonly string[])[];
  state: MappingFormState;
}

/**
 * Raw cell text under the chosen header row. Nothing here is parsed as a date
 * or an amount: the parser is the only interpreter (M2-D18). Mapped columns
 * carry their role above the header; unmapped ones are muted.
 */
export function MappingPreview({ candidate, sampleRows, state }: MappingPreviewProps) {
  const { t } = useStatementTranslation();
  if (!candidate) return null;
  const applicable = state.amountStyle === 'separate' ? SEPARATE_FIELDS : SINGLE_FIELDS;

  function rolesFor(header: string): string[] {
    if (header.trim() === '') return [];
    return applicable.filter((key) => state.columns[key] === header).map((key) => t(`statement:mapping.field.${key}`));
  }

  return (
    <Table density="compact" maxHeight="none">
      <TableHeader>
        <tr>
          {candidate.headers.map((header, index) => {
            const roles = rolesFor(header);
            return (
              <TableColumn key={index}>
                <span className={cn('block text-xs font-medium', roles.length ? 'text-primary' : 'text-text-subtle')}>
                  {roles.length ? roles.join(' / ') : t('statement:mapping.preview.notUsed')}
                </span>
                <span className={cn('block', roles.length ? 'text-text' : 'text-text-subtle')}>{header || ' '}</span>
              </TableColumn>
            );
          })}
        </tr>
      </TableHeader>
      <TableBody>
        {sampleRows.length === 0 ? (
          <TableRow>
            <TableCell colSpan={Math.max(candidate.headers.length, 1)} className="text-text-muted">
              {t('statement:mapping.preview.noSample')}
            </TableCell>
          </TableRow>
        ) : (
          sampleRows.map((row, rowIndex) => (
            <TableRow key={rowIndex}>
              {candidate.headers.map((header, index) => (
                <TableCell
                  key={index}
                  title={row[index] ?? ''}
                  className={cn('max-w-[14rem] truncate', rolesFor(header).length ? 'text-text' : 'text-text-subtle')}
                >
                  {row[index] ?? ''}
                </TableCell>
              ))}
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}
