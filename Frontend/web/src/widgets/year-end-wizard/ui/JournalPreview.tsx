import type { YearEndOverview } from '@books/shared';

import { shareAmounts } from '../../../entities/financial-year/index.js';
import type { ShareDraft } from '../../../entities/financial-year/index.js';
import { useYearEndTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { absMoney, formatMoney, isPositiveMoney } from '../../../shared/lib/money.js';
import { REPORT_NUM, REPORT_ROW, REPORT_TABLE, REPORT_TH, REPORT_THEAD } from '../../../shared/lib/reportTable.js';
import { Alert, SectionCard } from '../../../shared/ui/index.js';

interface Line {
  key: string;
  name: string;
  amount: string;
  debit: boolean;
}

/** The journal closing will post: profit is Dr appropriation, Cr the targets; a loss is the other way round (T-2002 D3). */
export function JournalPreview({ overview, shares }: { overview: YearEndOverview; shares: readonly ShareDraft[] }) {
  const { t } = useYearEndTranslation();
  const { result, target } = overview;
  if (!result) return null;
  if (result.kind === 'nil') return <Alert tone="info" title={t('yearEnd:transfer.nil')} />;

  const total = absMoney(result.netProfit);
  const profit = result.kind === 'profit';
  const nameOf = (id: string | null) => target.eligibleLedgers.find((l) => l.id === id)?.name ?? '';
  const amounts = shareAmounts(result.netProfit, shares, nameOf);
  const targets: Line[] = (
    target.mode === 'reserves'
      ? [{ key: 'reserves', name: target.suggestion[0]?.ledgerName ?? '', amount: total, debit: !profit }]
      : shares.map((s, i) => ({ key: s.ledgerId ?? String(i), name: nameOf(s.ledgerId), amount: amounts[i] ?? '0.00', debit: !profit }))
  ).filter((line) => isPositiveMoney(line.amount));
  const appropriation: Line = { key: 'appropriation', name: t('yearEnd:journal.appropriation'), amount: total, debit: profit };
  const lines = profit ? [appropriation, ...targets] : [...targets, appropriation];

  return (
    <SectionCard title={t('yearEnd:journal.title')} description={t('yearEnd:journal.description', { date: formatDate(overview.transferDate) })} bodyClassName="p-0">
      <div className="overflow-x-auto">
        <table className={`${REPORT_TABLE} min-w-[26rem]`}>
          <caption className="sr-only">{t('yearEnd:journal.title')}</caption>
          <thead className={REPORT_THEAD}>
            <tr>
              <th scope="col" className={`${REPORT_TH} text-left`}>{t('yearEnd:col.ledger')}</th>
              <th scope="col" className={`${REPORT_TH} text-right`}>{t('yearEnd:col.debit')}</th>
              <th scope="col" className={`${REPORT_TH} text-right`}>{t('yearEnd:col.credit')}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.key} className={REPORT_ROW}>
                <th scope="row" className="px-3 py-2 text-left font-normal">{line.name}</th>
                <td className={REPORT_NUM}>{line.debit ? formatMoney(line.amount) : '—'}</td>
                <td className={REPORT_NUM}>{line.debit ? '—' : formatMoney(line.amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-border-strong font-semibold">
              <th scope="row" className="px-3 py-2 text-left">{t('yearEnd:col.total')}</th>
              <td className={REPORT_NUM}>{formatMoney(total)}</td>
              <td className={REPORT_NUM}>{formatMoney(total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </SectionCard>
  );
}
