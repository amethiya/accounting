import type { AdjustmentAccount } from '@books/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { useAddGroupAdjustment, useDeleteGroupAdjustment, useGroupAdjustments } from '../../../entities/company-group/index.js';
import { translateApiError, useGroupReportsTranslation } from '../../../shared/i18n/index.js';
import { formatDate, isIsoDate } from '../../../shared/lib/dates.js';
import { cellAmount, compareMoney, formatMoney, isPositiveMoney, sumMoney } from '../../../shared/lib/money.js';
import { REPORT_NUM, REPORT_TABLE, REPORT_TH, REPORT_THEAD, REPORT_WRAP } from '../../../shared/lib/reportTable.js';
import { Alert, ApiErrorState, Button, Card, Combobox, ConfirmDialog, EmptyState, FormField, FormGrid, Input, Skeleton, toast } from '../../../shared/ui/index.js';

const SIDES = ['debit', 'credit'] as const;
interface Line {
  accountKey: string | null;
  debit: string;
  credit: string;
}
const EMPTY: Line = { accountKey: null, debit: '', credit: '' };
const isBlank = (l: Line): boolean => l.accountKey === null && l.debit.trim() === '' && l.credit.trim() === '';

/** M25: entries that take business between the companies out of the combined figures. They are never posted in any company's books. */
export function GroupAdjustments({ groupId, defaultDate }: { groupId: string; defaultDate: string }) {
  const { t } = useGroupReportsTranslation();
  const query = useGroupAdjustments(groupId);
  const remove = useDeleteGroupAdjustment(groupId);
  const [deleting, setDeleting] = useState<string | null>(null);
  if (query.isPending) return <Skeleton className="h-40 w-full" />;
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('groupReports:adjust.what')} />;
  const { accounts, adjustments } = query.data;
  return (
    <div className="flex flex-col gap-6">
      <AdjustmentForm groupId={groupId} accounts={accounts} defaultDate={defaultDate} />
      {adjustments.length === 0 ? (
        <EmptyState variant="inline" title={t('groupReports:adjust.empty')} />
      ) : (
        <ul aria-label={t('groupReports:tab.adjustments')} className="flex flex-col gap-3">
          {adjustments.map((a) => (
            <li key={a.id}>
              <Card className="flex flex-col gap-2 p-4 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium text-text">
                    {a.description}
                    <span className="block font-normal text-text-muted">{formatDate(a.date)}</span>
                  </p>
                  <Button type="button" size="sm" variant="ghost" aria-label={t('groupReports:adjust.delete', { name: a.description })} onClick={() => setDeleting(a.id)}>
                    <Trash2 aria-hidden="true" className="h-4 w-4" />
                  </Button>
                </div>
                <ul className="flex flex-col gap-1 text-text-muted">
                  {a.lines.map((l, i) => (
                    <li key={i} className="flex justify-between gap-3">
                      <span>{l.accountName}</span>
                      <span className="tabular-nums">
                        {isPositiveMoney(l.debit)
                          ? t('groupReports:adjust.debitOf', { amount: formatMoney(l.debit) })
                          : t('groupReports:adjust.creditOf', { amount: formatMoney(l.credit) })}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => (open ? undefined : setDeleting(null))}
        title={t('groupReports:adjust.deleteTitle')}
        description={t('groupReports:adjust.deleteBody')}
        confirmLabel={t('groupReports:adjust.deleteAction')}
        tone="danger"
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await remove.mutateAsync(deleting);
          } catch (error) {
            toast({ tone: 'danger', title: translateApiError(error) });
          }
          setDeleting(null);
        }}
      />
    </div>
  );
}

function AdjustmentForm({ groupId, accounts, defaultDate }: { groupId: string; accounts: AdjustmentAccount[]; defaultDate: string }) {
  const { t } = useGroupReportsTranslation();
  const add = useAddGroupAdjustment(groupId);
  const [date, setDate] = useState(defaultDate);
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState<Line[]>([EMPTY, EMPTY]);
  const [error, setError] = useState<string | null>(null);
  const totals = { debit: sumMoney(lines.map((l) => cellAmount(l.debit))), credit: sumMoney(lines.map((l) => cellAmount(l.credit))) };
  const setLine = (index: number, patch: Partial<Line>) => setLines(lines.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  const options = accounts.map((a) => ({ value: a.key, label: a.name, hint: t(`groupReports:nature.${a.nature}`) }));

  function problem(): string | null {
    const used = lines.filter((l) => !isBlank(l));
    if (!description.trim() || !isIsoDate(date)) return t('groupReports:adjust.error.required');
    const oneSide = (l: Line) => isPositiveMoney(cellAmount(l.debit)) !== isPositiveMoney(cellAmount(l.credit));
    if (used.length < 2 || !used.every((l) => l.accountKey !== null && oneSide(l))) return t('groupReports:adjust.error.lines');
    return compareMoney(totals.debit, totals.credit) === 0 ? null : t('groupReports:adjust.error.unbalanced');
  }

  async function submit() {
    const found = problem();
    setError(found);
    if (found) return;
    try {
      await add.mutateAsync({
        date,
        description: description.trim(),
        lines: lines.flatMap((l) => (l.accountKey === null ? [] : [{ accountKey: l.accountKey, debit: cellAmount(l.debit), credit: cellAmount(l.credit) }])),
      });
      toast({ tone: 'success', title: t('groupReports:adjust.saved') });
      setDescription('');
      setLines([EMPTY, EMPTY]);
    } catch (e) {
      setError(translateApiError(e));
    }
  }

  return (
    <Card className="p-4">
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div>
          <h2 className="text-base font-semibold text-text">{t('groupReports:adjust.new')}</h2>
          <p className="text-sm text-text-muted">{t('groupReports:adjust.hint')}</p>
        </div>
        {error ? <Alert tone="danger" title={error} /> : null}
        <FormGrid>
          <FormField label={t('groupReports:adjust.date')} hint={t('groupReports:adjust.dateHint')} required>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </FormField>
          <FormField label={t('groupReports:adjust.description')} required>
            <Input value={description} maxLength={200} autoComplete="off" placeholder={t('groupReports:adjust.placeholder')} onChange={(e) => setDescription(e.target.value)} />
          </FormField>
        </FormGrid>
        <div className={REPORT_WRAP}>
          <table className={`${REPORT_TABLE} min-w-[36rem]`}>
            <caption className="sr-only">{t('groupReports:adjust.new')}</caption>
            <thead className={REPORT_THEAD}>
              <tr>
                <th scope="col" className={`${REPORT_TH} text-left`}>
                  {t('groupReports:adjust.account')}
                </th>
                {SIDES.map((side) => (
                  <th key={side} scope="col" className={`${REPORT_TH} text-right`}>
                    {t(`groupReports:adjust.${side}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map((line, i) => (
                <tr key={i} className="border-t border-border">
                  <td className="px-2 py-1.5">
                    <Combobox
                      aria-label={t('groupReports:adjust.accountOf', { n: i + 1 })}
                      options={options}
                      value={line.accountKey}
                      clearable
                      onValueChange={(accountKey) => setLine(i, { accountKey })}
                    />
                  </td>
                  {SIDES.map((side) => (
                    <td key={side} className="w-40 px-2 py-1.5">
                      <Input
                        value={line[side]}
                        inputMode="decimal"
                        autoComplete="off"
                        maxLength={17}
                        className="text-right tabular-nums"
                        aria-label={t(`groupReports:adjust.${side}Line`, { n: i + 1 })}
                        onChange={(e) => setLine(i, side === 'debit' ? { debit: e.target.value, credit: '' } : { credit: e.target.value, debit: '' })}
                      />
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="border-t border-border-strong font-semibold">
                <th scope="row" className="px-3 py-2 text-left">
                  {t('groupReports:col.total')}
                </th>
                {SIDES.map((side) => (
                  <td key={side} className={REPORT_NUM}>
                    {formatMoney(totals[side])}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap justify-between gap-3">
          <Button type="button" variant="ghost" disabled={lines.length >= 20} onClick={() => setLines([...lines, EMPTY])}>
            <Plus aria-hidden="true" className="h-4 w-4" />
            {t('groupReports:adjust.addLine')}
          </Button>
          <Button type="submit" loading={add.isPending}>
            {t('groupReports:adjust.save')}
          </Button>
        </div>
      </form>
    </Card>
  );
}
