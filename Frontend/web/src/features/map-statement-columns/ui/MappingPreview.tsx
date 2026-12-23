import { useStatementTranslation } from '../../../shared/i18n/index.js';
import { cn } from '../../../shared/ui/index.js';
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
    <div className="max-w-full overflow-x-auto rounded-lg border border-border bg-surface shadow-card">
      <table className="w-full border-collapse text-sm">
        <thead className="sticky top-0 bg-header font-semibold text-header-foreground">
          <tr>
            {candidate.headers.map((header, index) => {
              const roles = rolesFor(header);
              return (
                <th key={index} scope="col" className="whitespace-nowrap px-3 py-2 text-left align-bottom font-normal">
                  <span className={cn('block text-xs font-medium', roles.length ? 'text-primary' : 'text-text-subtle')}>
                    {roles.length ? roles.join(' / ') : t('statement:mapping.preview.notUsed')}
                  </span>
                  <span className={cn('block', roles.length ? 'text-text' : 'text-text-subtle')}>{header || ' '}</span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sampleRows.length === 0 ? (
            <tr>
              <td colSpan={Math.max(candidate.headers.length, 1)} className="px-3 py-3 text-text-muted">
                {t('statement:mapping.preview.noSample')}
              </td>
            </tr>
          ) : (
            sampleRows.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-t border-border">
                {candidate.headers.map((header, index) => (
                  <td
                    key={index}
                    className={cn(
                      'max-w-[14rem] truncate px-3 py-1.5',
                      rolesFor(header).length ? 'text-text' : 'text-text-subtle',
                    )}
                    title={row[index] ?? ''}
                  >
                    {row[index] ?? ''}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
