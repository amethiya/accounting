import type { StockCountDetail } from '@books/shared';

import { useInventoryTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';

/** The sheet on paper, to walk around the store with. What the books say is left out on purpose, so people count and do not copy. */
export function BlankCountSheet({ sheet }: { sheet: StockCountDetail }) {
  const { t } = useInventoryTranslation();
  const cell = 'border border-black px-2 py-1.5 text-left align-top';
  const heads = ['#', t('common:record.item'), t('inventory:counts.code'), t('inventory:stock.col.unit'), t('inventory:counts.counted'), t('inventory:counts.note')];
  return (
    <div className="bg-white p-4 text-sm text-black">
      <h1 className="text-lg font-semibold">{t('inventory:counts.sheetOf', { date: formatDate(sheet.date) })}</h1>
      <p>{sheet.godown.name}</p>
      <p className="mb-3 mt-2">{t('inventory:counts.countedBy')}</p>
      {/* A paper form, not a list on the screen: the shared table would bring its search and page buttons. */}
      <div role="table" className="border-b border-black">
        <div role="row" className="grid grid-cols-[2.5rem_1fr_8rem_4rem_7rem_9rem] font-semibold">
          {heads.map((h) => (
            <span key={h} role="columnheader" className={cell}>
              {h}
            </span>
          ))}
        </div>
        {sheet.lines.map((l, i) => (
          <div key={l.id} role="row" className="grid break-inside-avoid grid-cols-[2.5rem_1fr_8rem_4rem_7rem_9rem]">
            {[i + 1, l.item.name, l.item.code ?? l.item.barcode ?? '', l.item.unit, '', ''].map((v, at) => (
              <span key={at} role="cell" className={cell}>
                {v}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
