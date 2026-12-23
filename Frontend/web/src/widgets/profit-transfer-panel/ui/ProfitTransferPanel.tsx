import type { YearEndOverview } from '@books/shared';
import { Plus, Trash2 } from 'lucide-react';

import { ResultAmount, shareAmounts, shareTotal, sharesProblem, splitEqually } from '../../../entities/financial-year/index.js';
import type { ShareDraft } from '../../../entities/financial-year/index.js';
import { useYearEndTranslation } from '../../../shared/i18n/index.js';
import { formatMoney, normalizeDecimalInput } from '../../../shared/lib/money.js';
import { REPORT_NUM, REPORT_TABLE, REPORT_TH, REPORT_THEAD } from '../../../shared/lib/reportTable.js';
import { Alert, Button, Combobox, FormField, Input, SectionCard, cn } from '../../../shared/ui/index.js';

export interface ProfitTransferPanelProps {
  overview: YearEndOverview;
  shares: readonly ShareDraft[];
  onSharesChange: (shares: ShareDraft[]) => void;
  readOnly: boolean;
}

/** Whole and decimal digits only, at most two decimals, so what is typed is always something the server can read. */
const typedPercent = (raw: string): string => raw.replace(/[^0-9.]/g, '').replace(/^(\d*\.?\d{0,2}).*$/, '$1').slice(0, 6);

/** The year's result and where it goes (T-2011 D3 step 2): one capital ledger, partner shares, or reserves. */
export function ProfitTransferPanel({ overview, shares, onSharesChange, readOnly }: ProfitTransferPanelProps) {
  const { t } = useYearEndTranslation();
  const { result, target } = overview;
  const nil = result?.kind === 'nil';
  const nameOf = (id: string | null) => target.eligibleLedgers.find((l) => l.id === id)?.name ?? '';
  const options = target.eligibleLedgers.map((l) => ({ value: l.id, label: l.name, hint: l.groupName }));
  const amounts = result ? shareAmounts(result.netProfit, shares, nameOf) : [];
  const problem = target.mode === 'capital_split' ? sharesProblem(shares) : null;
  const update = (index: number, patch: Partial<ShareDraft>) => onSharesChange(shares.map((s, i) => (i === index ? { ...s, ...patch } : s)));

  return (
    <div className="flex flex-col gap-4">
      {result ? (
        <SectionCard title={t('yearEnd:transfer.resultTitle', { label: overview.financialYear.label })}>
          <p className="text-2xl font-semibold text-text">
            <ResultAmount netProfit={result.netProfit} />
          </p>
          <p className="mt-1 text-sm text-text-muted">{t('yearEnd:transfer.closingStock', { amount: formatMoney(result.closingStock) })}</p>
        </SectionCard>
      ) : (
        <Alert tone="info" title={t('yearEnd:transfer.hidden')} />
      )}

      {nil ? <Alert tone="info" title={t('yearEnd:transfer.nil')} /> : null}

      {!nil && target.mode === 'reserves' ? (
        <SectionCard title={t('yearEnd:transfer.title')} description={t('yearEnd:transfer.reservesHint')}>
          <p className="font-medium text-text">{t('yearEnd:transfer.reserves', { ledger: target.suggestion[0]?.ledgerName ?? '' })}</p>
        </SectionCard>
      ) : null}

      {!nil && target.mode === 'capital_single' ? (
        <SectionCard title={t('yearEnd:transfer.title')} description={t('yearEnd:transfer.singleHint')}>
          <FormField label={t('yearEnd:transfer.capitalLedger')} required className="max-w-md">
            <Combobox
              options={options}
              value={shares[0]?.ledgerId ?? null}
              disabled={readOnly}
              placeholder={t('yearEnd:transfer.chooseLedger')}
              onValueChange={(ledgerId) => onSharesChange(ledgerId ? [{ ledgerId, sharePercent: '100.00' }] : [])}
            />
          </FormField>
        </SectionCard>
      ) : null}

      {!nil && target.mode === 'capital_split' ? (
        <SectionCard
          title={t('yearEnd:transfer.title')}
          description={t('yearEnd:transfer.splitHint')}
          actions={
            readOnly ? null : (
              <Button type="button" size="sm" variant="outline" disabled={shares.length === 0} onClick={() => onSharesChange(splitEqually(shares))}>
                {t('yearEnd:transfer.splitEqually')}
              </Button>
            )
          }
        >
          <div className="flex flex-col gap-3">
            <div className="overflow-x-auto">
              <table className={`${REPORT_TABLE} min-w-[30rem]`}>
                <caption className="sr-only">{t('yearEnd:transfer.sharesCaption')}</caption>
                <thead className={REPORT_THEAD}>
                  <tr>
                    <th scope="col" className={`${REPORT_TH} text-left`}>{t('yearEnd:transfer.partner')}</th>
                    <th scope="col" className={`${REPORT_TH} w-32 text-right`}>{t('yearEnd:transfer.share')}</th>
                    <th scope="col" className={`${REPORT_TH} w-40 text-right`}>{t('yearEnd:col.amount')}</th>
                    {readOnly ? null : (
                      <th scope="col" className={`${REPORT_TH} w-12`}>
                        <span className="sr-only">{t('yearEnd:transfer.remove')}</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {shares.map((share, index) => {
                    const used = new Set(shares.filter((_, i) => i !== index).map((s) => s.ledgerId));
                    const partner = nameOf(share.ledgerId) || t('yearEnd:transfer.partnerNumber', { number: index + 1 });
                    return (
                      <tr key={`partner-${index}`} className="border-t border-border">
                        <td className="px-3 py-2">
                          <Combobox
                            aria-label={t('yearEnd:transfer.ledgerFor', { number: index + 1 })}
                            options={options.filter((o) => !used.has(o.value))}
                            value={share.ledgerId}
                            disabled={readOnly}
                            placeholder={t('yearEnd:transfer.chooseLedger')}
                            onValueChange={(ledgerId) => update(index, { ledgerId })}
                          />
                        </td>
                        <td className="px-3 py-2">
                          <Input
                            aria-label={t('yearEnd:transfer.shareFor', { partner })}
                            inputMode="decimal"
                            value={share.sharePercent}
                            disabled={readOnly}
                            className="text-right tabular-nums"
                            onChange={(e) => update(index, { sharePercent: typedPercent(e.target.value) })}
                            onBlur={() => {
                              const clean = normalizeDecimalInput(share.sharePercent.replace(/\.$/, ''), 2);
                              if (clean !== null) update(index, { sharePercent: clean });
                            }}
                          />
                        </td>
                        <td className={REPORT_NUM}>{amounts[index] ? formatMoney(amounts[index]) : '—'}</td>
                        {readOnly ? null : (
                          <td className="px-1 py-2">
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label={t('yearEnd:transfer.removePartner', { partner })}
                              onClick={() => onSharesChange(shares.filter((_, i) => i !== index))}
                            >
                              <Trash2 aria-hidden="true" className="h-4 w-4" />
                            </Button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-border-strong font-semibold">
                    <th scope="row" className="px-3 py-2 text-left">{t('yearEnd:transfer.shareTotal')}</th>
                    <td className={cn(REPORT_NUM, problem === 'total' && 'text-danger')}>{shareTotal(shares)}%</td>
                    <td colSpan={readOnly ? 1 : 2} />
                  </tr>
                </tfoot>
              </table>
            </div>
            {problem ? (
              <p role="alert" className="text-sm text-danger">
                {t(`yearEnd:transfer.problem.${problem}`)}
              </p>
            ) : null}
            {readOnly ? null : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="self-start"
                disabled={shares.length >= options.length}
                onClick={() => onSharesChange([...shares, { ledgerId: null, sharePercent: '' }])}
              >
                <Plus aria-hidden="true" className="h-4 w-4" />
                {t('yearEnd:transfer.addPartner')}
              </Button>
            )}
            <p className="text-sm text-text-muted">{t('yearEnd:transfer.deedNote')}</p>
          </div>
        </SectionCard>
      ) : null}
    </div>
  );
}
