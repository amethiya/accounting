import { CA_FORMAT_SECTIONS } from '@books/shared';
import type { CaBalanceSheetResponse } from '@books/shared';

import { CaTable, CaRow } from './CaTable.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { TableBody } from '../../shared/ui/index.js';

const SIDES = ['liability', 'asset'] as const;

/** The statement itself: owners' funds and liabilities, then assets, each line with its note number. */
export function CaStatement({ data }: { data: CaBalanceSheetResponse }) {
  const { t } = useAppTranslation('reports');
  return (
    <CaTable caption={t('items.balance_sheet_ca.title')} columns={data.columns}>
      {SIDES.map((side) => (
        <TableBody key={side}>
          <CaRow tone="section" label={t(`caFormat.side.${side}`)} columns={data.columns.length} />
          {CA_FORMAT_SECTIONS.filter((s) => s.side === side).map((s) => {
            const lines = data.lines.filter((l) => (s.heads as readonly string[]).includes(l.head));
            if (lines.length === 0) return null;
            return [
              <CaRow key={s.key} tone="heading" depth={1} label={t(`caFormat.section.${s.key}`)} columns={data.columns.length} />,
              ...lines.map((l) => (
                <CaRow
                  key={l.head}
                  depth={2}
                  label={t(`caFormat.head.${l.head}`)}
                  note={
                    <a href={`#ca-note-${l.noteNo}`} className="font-medium text-primary underline underline-offset-2" aria-label={t('caFormat.openNote', { no: l.noteNo })}>
                      {l.noteNo}
                    </a>
                  }
                  amounts={l.amounts}
                />
              )),
              <CaRow key={`${s.key}-total`} tone="heading" depth={1} label={t(`caFormat.sectionTotal.${s.key}`)} amounts={data.sectionTotals[s.key] ?? []} />,
            ];
          })}
          <CaRow tone="total" label={t('caFormat.row.total')} amounts={side === 'asset' ? data.totals.assets : data.totals.liabilities} />
        </TableBody>
      ))}
    </CaTable>
  );
}
