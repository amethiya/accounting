import type { Gstr3bView } from '@books/shared';
import { periodRange } from '@books/shared';
import { BookOpenCheck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { useVoucherOutcome } from './useVoucherOutcome.js';
import { useCreateGstVoucher } from '../../../entities/gst/index.js';
import { useAllPermissions } from '../../../shared/hooks/useAllPermissions.js';
import { useGstTranslation } from '../../../shared/i18n/index.js';
import { formatMoney, sumMoney } from '../../../shared/lib/money.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input } from '../../../shared/ui/index.js';
import type { PlannedLineKind } from '../model/setoffPlan.js';
import { planSetoffLines } from '../model/setoffPlan.js';

export interface CreateSetoffActionProps {
  view: Gstr3bView | undefined;
  period: string;
}

/**
 * "Create set-off journal" (T-1914 D6, Q-GST-19 A): shows the lines, asks for the date (default: the last day of the period) and
 * creates a DRAFT journal. Nothing is posted; the user reviews and posts it. Needs `gst.create` and `accounting.create`.
 */
export function CreateSetoffAction({ view, period }: CreateSetoffActionProps) {
  const { t } = useGstTranslation();
  const allowed = useAllPermissions(['gst.create', 'accounting.create']);
  const outcome = useVoucherOutcome('setoff');
  const mutation = useCreateGstVoucher(period);
  const end = periodRange(period).to;
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(end);
  const lines = useMemo(() => (view ? planSetoffLines(view.t61) : []), [view]);
  const debit = sumMoney(lines.map((l) => l.debit));
  const credit = sumMoney(lines.map((l) => l.credit));

  useEffect(() => {
    if (open) setDate(end);
  }, [open, end]);

  if (!allowed) return null;

  async function create() {
    try {
      const result = await mutation.mutateAsync({ kind: 'setoff', ...(date ? { date } : {}) });
      setOpen(false);
      outcome.created(result.voucherId, result.warnings);
    } catch (error) {
      if (outcome.failed(error)) setOpen(false);
    }
  }

  const label = (kind: PlannedLineKind, head: string | null) => {
    const name = head === 'cess' ? 'Cess' : (head ?? '').toUpperCase();
    return t(`gst:vouchers.setoff.line.${kind}`, { head: name });
  };

  return (
    <>
      <Button type="button" variant="outline" disabled={!view} onClick={() => setOpen(true)}>
        <BookOpenCheck aria-hidden="true" className="size-4" />
        {t('gst:vouchers.setoff.button')}
      </Button>
      <Dialog open={open} onOpenChange={(next) => !mutation.isPending && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('gst:vouchers.setoff.title')}</DialogTitle>
            <DialogDescription>{t('gst:vouchers.setoff.description')}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            {lines.length === 0 ? (
              <Alert tone="info" title={t('gst:vouchers.setoff.nothing')} />
            ) : (
              <div className="overflow-hidden rounded-md border border-border">
                <table className="w-full text-sm">
                  <caption className="sr-only">{t('gst:vouchers.setoff.linesCaption')}</caption>
                  <thead className="bg-header text-xs font-semibold text-header-foreground">
                    <tr>
                      <th scope="col" className="px-3 py-2 text-left font-medium">{t('gst:vouchers.setoff.account')}</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">{t('gst:vouchers.debit')}</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">{t('gst:vouchers.credit')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {lines.map((l) => (
                      <tr key={`${l.kind}-${l.head ?? 'cash'}`}>
                        <td className="px-3 py-1.5 text-text">{label(l.kind, l.head)}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{l.debit === '0.00' ? '' : formatMoney(l.debit)}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{l.credit === '0.00' ? '' : formatMoney(l.credit)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t border-border bg-surface-muted font-semibold">
                    <tr>
                      <td className="px-3 py-2 text-text">{t('gst:vouchers.total')}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatMoney(debit)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatMoney(credit)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
            <FormField label={t('gst:vouchers.date')} required hint={t('gst:vouchers.setoff.dateHint')}>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} disabled={mutation.isPending} />
            </FormField>
            <p className="text-sm text-text-muted">{t('gst:vouchers.draftNote')}</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={mutation.isPending}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="button" loading={mutation.isPending} disabled={lines.length === 0 || !date} onClick={() => void create()}>
              {t('gst:vouchers.setoff.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
