import { PROFIT_VIEW_KEYS, findLedgerDefault } from '@books/shared';
import type { Gstr3bBooksCheckRow } from '@books/shared';
import { useQueries } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ChevronDown } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { listMasters, mastersKeys } from '../../../shared/api/masters.js';
import { useAllPermissions } from '../../../shared/hooks/useAllPermissions.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { SectionCard, cn } from '../../../shared/ui/index.js';

const KEYS = {
  output: { igst: 'output_igst', cgst: 'output_cgst', sgst: 'output_sgst', cess: 'output_cess' },
  input: { igst: 'input_igst', cgst: 'input_cgst', sgst: 'input_sgst', cess: 'input_cess' },
  rcm: { igst: 'rcm_igst_payable', cgst: 'rcm_cgst_payable', sgst: 'rcm_sgst_payable', cess: 'rcm_cess_payable' },
} as const;
const HEAD_NAME = { igst: 'IGST', cgst: 'CGST', sgst: 'SGST', cess: 'Cess' } as const;
const LINES = ['output', 'input', 'rcm'] as const;

const isNonZero = (v: string): boolean => /[1-9]/.test(v);

export interface GstBooksCheckProps {
  rows: readonly Gstr3bBooksCheckRow[];
  range: { from: string; to: string };
}

const LINK = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * The books check (T-1914 D3): the 3B working against the movement of the GST ledgers for the same dates, per line and head.
 * A difference is shown in `warning` with the usual reasons and a link to that ledger's statement for the period. All zero: collapsed.
 */
export function GstBooksCheck({ rows, range }: GstBooksCheckProps) {
  const { t } = useGstTranslation();
  const companyKey = useCompanyKey();
  const canOpenLedger = useAllPermissions(PROFIT_VIEW_KEYS);
  const differing = useMemo(() => rows.filter((r) => isNonZero(r.difference)), [rows]);
  const allAgree = differing.length === 0;
  const [manual, setManual] = useState<boolean | null>(null);
  const expanded = manual ?? !allAgree;
  const panelId = useId();

  // The ledger of each differing row is found by its default name; its id is not in the 3B view.
  const lookups = useQueries({
    queries: differing.map((row) => {
      const name = findLedgerDefault(KEYS[row.line][row.head])?.name ?? '';
      const query = { search: name, status: 'active' as const, pageSize: 10 };
      return {
        queryKey: mastersKeys.list(companyKey, 'ledgers', query),
        queryFn: () => listMasters('ledgers', query),
        enabled: canOpenLedger && name !== '',
        staleTime: 60_000,
        select: (page: Awaited<ReturnType<typeof listMasters<'ledgers'>>>) => page.data.find((l) => l.name === name)?.id ?? null,
      };
    }),
  });
  const ledgerIdOf = (row: Gstr3bBooksCheckRow): string | null => {
    const i = differing.indexOf(row);
    return i >= 0 ? (lookups[i]?.data ?? null) : null;
  };

  return (
    <SectionCard
      title={t('gst:booksCheck.title')}
      description={t('gst:booksCheck.description')}
      actions={
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setManual(!expanded)}
          className="inline-flex items-center gap-1 rounded text-sm font-medium text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {expanded ? t('gst:booksCheck.hide') : t('gst:booksCheck.show')}
          <ChevronDown aria-hidden="true" className={cn('size-4 transition-transform', expanded && 'rotate-180')} />
        </button>
      }
    >
      {allAgree ? (
        <p className="flex items-center gap-2 text-sm text-success">
          <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
          {t('gst:booksCheck.agree')}
        </p>
      ) : (
        <div role="alert" className="flex items-start gap-2 text-sm text-warning">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{t('gst:booksCheck.differs', { count: differing.length })}</span>
        </div>
      )}

      <div id={panelId} hidden={!expanded} className="mt-4 flex flex-col gap-4">
        {LINES.map((line) => {
          const lineRows = rows.filter((r) => r.line === line);
          const hasDiff = lineRows.some((r) => isNonZero(r.difference));
          return (
            <div key={line} className="flex flex-col gap-1">
              <h4 className="text-sm font-semibold text-text">{t(`gst:booksCheck.line.${line}`)}</h4>
              <p className="text-xs text-text-muted">{t(`gst:booksCheck.lineHelp.${line}`)}</p>
              <div className="overflow-hidden rounded-md border border-border">
                <table className="w-full text-sm">
                  <caption className="sr-only">{t(`gst:booksCheck.line.${line}`)}</caption>
                  <thead className="bg-header text-xs font-semibold text-header-foreground">
                    <tr>
                      <th scope="col" className="px-2 py-2 text-left font-medium sm:px-3">{t('gst:booksCheck.head')}</th>
                      <th scope="col" className="px-2 py-2 text-right font-medium sm:px-3">{t('gst:booksCheck.working')}</th>
                      <th scope="col" className="px-2 py-2 text-right font-medium sm:px-3">{t('gst:booksCheck.ledgers')}</th>
                      <th scope="col" className="px-2 py-2 text-right font-medium sm:px-3">{t('gst:booksCheck.difference')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {lineRows.map((row) => {
                      const differs = isNonZero(row.difference);
                      const ledgerId = differs ? ledgerIdOf(row) : null;
                      return (
                        <tr key={row.head} className={cn(differs && 'bg-warning-subtle')}>
                          <th scope="row" className="px-2 py-1.5 text-left font-medium text-text sm:px-3">
                            {HEAD_NAME[row.head]}
                          </th>
                          <td className="px-2 py-1.5 text-right tabular-nums sm:px-3">{formatMoney(row.working)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums sm:px-3">{formatMoney(row.ledgers)}</td>
                          <td className={cn('px-2 py-1.5 text-right tabular-nums sm:px-3', differs && 'font-semibold text-warning')}>
                            {formatMoney(row.difference)}
                            {ledgerId ? (
                              <div className="text-xs font-normal">
                                <Link to={`/accounting/ledgers/${ledgerId}?dateFrom=${range.from}&dateTo=${range.to}`} className={LINK}>
                                  {t('gst:booksCheck.openLedger')}
                                </Link>
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {hasDiff ? <p className="text-xs text-warning">{t(`gst:booksCheck.reason.${line}`)}</p> : null}
            </div>
          );
        })}
      </div>
    </SectionCard>
  );
}
