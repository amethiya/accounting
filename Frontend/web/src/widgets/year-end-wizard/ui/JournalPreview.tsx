import type { YearEndOverview } from '@books/shared';

import { shareAmounts } from '../../../entities/financial-year/index.js';
import type { ShareDraft } from '../../../entities/financial-year/index.js';
import { useYearEndTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { absMoney, formatMoney, isPositiveMoney } from '../../../shared/lib/money.js';
import { Alert, SectionCard, Table, TableBody, TableCell, TableColumn, TableFooter, TableHeader, TableRow } from '../../../shared/ui/index.js';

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
      <Table bare maxHeight="none" className="min-w-[26rem]">
        <caption className="sr-only">{t('yearEnd:journal.title')}</caption>
        <TableHeader>
          <tr>
            <TableColumn>{t('yearEnd:col.ledger')}</TableColumn>
            <TableColumn align="right">{t('yearEnd:col.debit')}</TableColumn>
            <TableColumn align="right">{t('yearEnd:col.credit')}</TableColumn>
          </tr>
        </TableHeader>
        <TableBody>
          {lines.map((line) => (
            <TableRow key={line.key}>
              <TableCell rowHeader>{line.name}</TableCell>
              <TableCell kind="money">{line.debit ? formatMoney(line.amount) : '—'}</TableCell>
              <TableCell kind="money">{line.debit ? '—' : formatMoney(line.amount)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <tr className="font-semibold">
            <TableCell rowHeader>{t('yearEnd:col.total')}</TableCell>
            <TableCell kind="money">{formatMoney(total)}</TableCell>
            <TableCell kind="money">{formatMoney(total)}</TableCell>
          </tr>
        </TableFooter>
      </Table>
    </SectionCard>
  );
}
