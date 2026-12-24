import type { Gstr3bHeads, Gstr3bView } from '@books/shared';
import { GSTR3B_HEADS } from '@books/shared';
import { useMemo } from 'react';

import { AmountTable } from './AmountTable.js';
import type { AmountRow } from './AmountTable.js';
import { SetoffMatrix } from './SetoffMatrix.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { formatMoney, isPositiveMoney, sumMoney } from '../../../shared/lib/money.js';
import { cn } from '../../../shared/ui/index.js';

const HEAD_COLUMNS = ['IGST', 'CGST', 'SGST', 'Cess'] as const;
const heads = (h: Gstr3bHeads): string[] => [h.igst, h.cgst, h.sgst, h.cess];
const nonZero = (h: Gstr3bHeads): boolean => heads(h).some((v) => /[1-9]/.test(v));

/** Tables 3.1, 3.2, 4, 5, 5.1 and 6.1 of the GSTR-3B in the portal's order, with the set-off grid (T-1914 D2). */
export function Gstr3bTables({ view }: { view: Gstr3bView }) {
  const { t } = useGstTranslation();
  const taxableCols = [t('gst:gstr3b.col.taxable'), ...HEAD_COLUMNS];

  const t31: AmountRow[] = useMemo(() => {
    const a = view.t31.a;
    const b = view.t31.b;
    const d = view.t31.d;
    const rows: AmountRow[] = [
      { key: 'a', label: t('gst:gstr3b.t31.a'), hint: t('gst:gstr3b.t31.aHint'), cells: [a.taxable, a.igst, a.cgst, a.sgst, a.cess] },
      { key: 'b', label: t('gst:gstr3b.t31.b'), hint: t('gst:gstr3b.t31.bHint'), cells: [b.taxable, b.igst, null, null, b.cess] },
      { key: 'c', label: t('gst:gstr3b.t31.c'), hint: t('gst:gstr3b.t31.cHint'), cells: [view.t31.c.taxable, null, null, null, null] },
      { key: 'd', label: t('gst:gstr3b.t31.d'), hint: t('gst:gstr3b.t31.dHint'), cells: [d.taxable, d.igst, d.cgst, d.sgst, d.cess] },
      { key: 'e', label: t('gst:gstr3b.t31.e'), hint: t('gst:gstr3b.t31.eHint'), cells: [view.t31.e.taxable, null, null, null, null] },
    ];
    const e = view.t311;
    if ([e.taxable, e.igst, e.cgst, e.sgst, e.cess].some((v) => /[1-9]/.test(v))) {
      rows.push({ key: 'eco', label: t('gst:gstr3b.t31.eco'), hint: t('gst:gstr3b.t31.ecoHint'), cells: [e.taxable, e.igst, e.cgst, e.sgst, e.cess] });
    }
    return rows;
  }, [view.t31, view.t311, t]);

  const t4 = view.t4;
  const t4Rows: AmountRow[] = [
    { key: 'a-head', label: t('gst:gstr3b.t4.aHead'), cells: [], heading: true },
    { key: 'a1', label: t('gst:gstr3b.t4.a1'), hint: t('gst:gstr3b.t4.a1Hint'), cells: heads(t4.a1) },
    { key: 'a2', label: t('gst:gstr3b.t4.a2'), hint: t('gst:gstr3b.t4.a2Hint'), cells: heads(t4.a2) },
    { key: 'a3', label: t('gst:gstr3b.t4.a3'), hint: t('gst:gstr3b.t4.a3Hint'), cells: heads(t4.a3) },
    { key: 'a4', label: t('gst:gstr3b.t4.a4'), hint: t('gst:gstr3b.t4.a4Hint'), cells: heads(t4.a4) },
    { key: 'a5', label: t('gst:gstr3b.t4.a5'), hint: t('gst:gstr3b.t4.a5Hint'), cells: heads(t4.a5) },
    { key: 'b-head', label: t('gst:gstr3b.t4.bHead'), cells: [], heading: true },
    { key: 'b1', label: t('gst:gstr3b.t4.b1'), hint: t('gst:gstr3b.t4.b1Hint'), cells: heads(t4.b1) },
    { key: 'b2', label: t('gst:gstr3b.t4.b2'), hint: t('gst:gstr3b.t4.b2Hint'), cells: heads(t4.b2) },
    { key: 'c', label: t('gst:gstr3b.t4.c'), hint: t('gst:gstr3b.t4.cHint'), cells: heads(t4.c), emphasis: true },
    { key: 'd-head', label: t('gst:gstr3b.t4.dHead'), cells: [], heading: true },
    { key: 'd1', label: t('gst:gstr3b.t4.d1'), hint: t('gst:gstr3b.t4.d1Hint'), cells: heads(t4.d1) },
    { key: 'd2', label: t('gst:gstr3b.t4.d2'), hint: t('gst:gstr3b.t4.d2Hint'), cells: heads(t4.d2) },
  ];

  const t5 = view.t5;
  const t5Rows: AmountRow[] = [
    { key: 'exempt', label: t('gst:gstr3b.t5.exemptNil'), hint: t('gst:gstr3b.t5.exemptNilHint'), cells: [t5.exemptNil.inter, t5.exemptNil.intra] },
    { key: 'nongst', label: t('gst:gstr3b.t5.nonGst'), hint: t('gst:gstr3b.t5.nonGstHint'), cells: [t5.nonGst.inter, t5.nonGst.intra] },
  ];

  const t51 = view.t51;
  const t51Rows: AmountRow[] = [
    { key: 'interest', label: t('gst:gstr3b.t51.interest'), cells: heads(t51.interest) },
    { key: 'late', label: t('gst:gstr3b.t51.lateFee'), cells: [null, t51.lateFee.cgst, t51.lateFee.sgst, null] },
  ];

  const t61 = view.t61;
  const used = (head: (typeof GSTR3B_HEADS)[number]) => sumMoney(t61.utilisation.filter((u) => u.from === head).map((u) => u.amount));
  const t61Rows: AmountRow[] = [
    { key: 'liab', label: t('gst:gstr3b.t61.liability'), hint: t('gst:gstr3b.t61.liabilityHint'), cells: heads(t61.liability.other) },
    { key: 'liabRcm', label: t('gst:gstr3b.t61.liabilityRcm'), hint: t('gst:gstr3b.t61.liabilityRcmHint'), cells: heads(t61.liability.rcm) },
    { key: 'credit', label: t('gst:gstr3b.t61.credit'), hint: t('gst:gstr3b.t61.creditHint'), cells: heads(t61.credit) },
    { key: 'used', label: t('gst:gstr3b.t61.used'), hint: t('gst:gstr3b.t61.usedHint'), cells: GSTR3B_HEADS.map(used) },
    { key: 'cash', label: t('gst:gstr3b.t61.cash'), hint: t('gst:gstr3b.t61.cashHint'), cells: heads(t61.cashPayable.other), emphasis: true },
    { key: 'cashRcm', label: t('gst:gstr3b.t61.cashRcm'), hint: t('gst:gstr3b.t61.cashRcmHint'), cells: heads(t61.cashPayable.rcm), emphasis: true },
    { key: 'carry', label: t('gst:gstr3b.t61.carried'), hint: t('gst:gstr3b.t61.carriedHint'), cells: heads(t61.creditCarriedForward) },
  ];
  const cashDue = isPositiveMoney(t61.cashPayable.total);

  return (
    <div className="flex flex-col gap-4">
      <AmountTable title={t('gst:gstr3b.t31.title')} description={t('gst:gstr3b.t31.description')} caption={t('gst:gstr3b.t31.title')} columns={taxableCols} rows={t31} />
      <AmountTable
        title={t('gst:gstr3b.t32.title')}
        description={t('gst:gstr3b.t32.description')}
        caption={t('gst:gstr3b.t32.title')}
        columns={[t('gst:gstr3b.col.taxable'), 'IGST']}
        rows={
          view.t32.length === 0
            ? [{ key: 'none', label: t('gst:gstr3b.t32.none'), cells: [null, null] }]
            : view.t32.map((r) => ({ key: r.placeOfSupply, label: t('gst:gstr3b.t32.pos', { code: r.placeOfSupply }), cells: [r.taxable, r.igst] }))
        }
      />
      <AmountTable title={t('gst:gstr3b.t4.title')} description={t('gst:gstr3b.t4.description')} caption={t('gst:gstr3b.t4.title')} columns={[...HEAD_COLUMNS]} rows={t4Rows} footnote={t('gst:gstr3b.t4.footnote')} />
      <AmountTable
        title={t('gst:gstr3b.t5.title')}
        description={t('gst:gstr3b.t5.description')}
        caption={t('gst:gstr3b.t5.title')}
        columns={[t('gst:gstr3b.t5.inter'), t('gst:gstr3b.t5.intra')]}
        rows={t5Rows}
      />
      <AmountTable
        title={t('gst:gstr3b.t51.title')}
        description={t('gst:gstr3b.t51.description')}
        caption={t('gst:gstr3b.t51.title')}
        columns={[...HEAD_COLUMNS]}
        rows={t51Rows}
        footnote={nonZero(t51.interest) ? undefined : t('gst:gstr3b.t51.footnote')}
      />

      <div className={cn('flex flex-col gap-1 rounded-lg border p-4', cashDue ? 'border-primary bg-primary-subtle' : 'border-border bg-surface')}>
        <span className="text-sm font-medium text-text-muted">{t('gst:gstr3b.cashToPay')}</span>
        <span className="text-2xl font-semibold tabular-nums text-text">{formatMoney(t61.cashPayable.total)}</span>
        <span className="text-xs text-text-muted">{cashDue ? t('gst:gstr3b.cashHelp') : t('gst:gstr3b.cashNone')}</span>
      </div>
      <AmountTable title={t('gst:gstr3b.t61.title')} description={t('gst:gstr3b.t61.description')} caption={t('gst:gstr3b.t61.title')} columns={[...HEAD_COLUMNS]} rows={t61Rows} />
      <SetoffMatrix t61={t61} />
    </div>
  );
}
