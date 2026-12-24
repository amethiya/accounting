import type { CaBalanceSheetResponse, CaFormatNoteRow } from '@books/shared';

import { CaRow, CaTable } from './CaTable.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { TableBody, TableCell, TableRow } from '../../shared/ui/index.js';

const TONE_OF = { heading: 'heading', row: 'row', total: 'heading' } as const;

/** Every note in one table, in order, so the numbers in the statement lead straight to them. */
export function CaNotes({ data }: { data: CaBalanceSheetResponse }) {
  const { t } = useAppTranslation('reports');
  const label = (r: CaFormatNoteRow) => (r.labelKey ? t(`caFormat.row.${r.labelKey}` as 'caFormat.row.total') : r.name);
  return (
    <CaTable caption={t('caFormat.row.notes')} columns={data.columns}>
      {data.notes.map((n) => {
        const written = n.textKey ? data.texts.find((x) => x.key === n.textKey) : undefined;
        return (
          <TableBody key={n.no}>
            <CaRow id={`ca-note-${n.no}`} tone="section" label={n.head ? t(`caFormat.head.${n.head}`) : t(`caFormat.text.${n.textKey ?? 'other'}`)} note={n.no} columns={data.columns.length} />
            {n.rows.map((r, i) => (
              <CaRow
                key={i}
                tone={TONE_OF[r.kind]}
                depth={r.depth + 1}
                label={label(r)}
                note={r.percent ? `${r.percent}%` : null}
                {...(r.kind === 'heading' ? { columns: data.columns.length } : { amounts: r.amounts })}
              />
            ))}
            {written ? (
              <TableRow>
                <TableCell colSpan={2 + data.columns.length} className="whitespace-pre-line pl-8 text-text">
                  {written.text}
                  {written.carriedFrom ? <span className="mt-1 block text-xs text-text-muted">{t('caFormat.carried', { year: written.carriedFrom })}</span> : null}
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        );
      })}
    </CaTable>
  );
}
