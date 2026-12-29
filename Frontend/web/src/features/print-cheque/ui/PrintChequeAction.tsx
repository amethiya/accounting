import { CHEQUE_PAYEE_MAX } from '@books/shared';
import { Banknote } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';

import { fetchCheque, getChequePrint } from '../../../shared/api/printing.js';
import { useModuleMutation, useModuleQuery } from '../../../shared/hooks/useModuleData.js';
import { translateApiError, useBankingTranslation } from '../../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { printPdf } from '../../../shared/lib/print.js';
import { Alert, Button, Can, CardSkeleton, Checkbox, DescriptionList, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input } from '../../../shared/ui/index.js';

/** "Print cheque" on a payment or contra made by cheque (`banking.print`, T-6509). */
export function PrintChequeAction({ documentId }: { documentId: string }) {
  const { t } = useBankingTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Can permission="banking.print">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <Banknote aria-hidden="true" className="h-4 w-4" />
        {t('banking:chequePrint.action')}
      </Button>
      {open ? <PrintChequeDialog documentId={documentId} onClose={() => setOpen(false)} /> : null}
    </Can>
  );
}

function PrintChequeDialog({ documentId, onClose }: { documentId: string; onClose: () => void }) {
  const { t } = useBankingTranslation();
  const query = useModuleQuery(['banking', 'cheque-print', documentId], (signal) => getChequePrint(documentId, signal));
  const [payee, setPayee] = useState('');
  const [accountPayee, setAccountPayee] = useState(true);
  const print = useModuleMutation(() => printPdf(() => fetchCheque(documentId, { payee: payee.trim(), accountPayee })));
  const info = query.data;
  const suggested = info?.payee;
  useEffect(() => {
    if (suggested) setPayee(suggested);
  }, [suggested]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      await print.mutateAsync(undefined);
      onClose();
    } catch {
      // Shown in the dialog.
    }
  }
  const last = info?.prints[0];
  const error = query.error ?? print.error;

  return (
    <Dialog open onOpenChange={(open) => !open && !print.isPending && onClose()}>
      <DialogContent>
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t('banking:chequePrint.title')}</DialogTitle>
            <DialogDescription>{t('banking:chequePrint.description')}</DialogDescription>
          </DialogHeader>
          {error ? <Alert tone="danger" title={translateApiError(error)} /> : null}
          {query.isPending ? <CardSkeleton className="h-32" /> : null}
          {info ? (
            <>
              {last ? <Alert tone="warning" title={t('banking:chequePrint.printedBefore', { at: formatDateTime(last.at), by: last.by ?? '' })} description={t('banking:chequePrint.printedBeforeHint')} /> : null}
              {info.layoutSaved || !info.bankAccount ? null : (
                <Alert
                  tone="info"
                  title={t('banking:chequePrint.noLayout', { bank: info.bankAccount.name })}
                  description={
                    <Link to={`/banking/cheque-layout?account=${info.bankAccount.id}`} className="font-medium underline underline-offset-2">
                      {t('banking:chequePrint.setLayout')}
                    </Link>
                  }
                />
              )}
              <DescriptionList
                items={[
                  { label: t('banking:chequePrint.number'), value: info.chequeNumber },
                  { label: t('banking:chequePrint.date'), value: formatDate(info.date) },
                  { label: t('banking:chequePrint.amount'), value: formatMoney(info.amount) },
                  { label: t('banking:chequePrint.words'), value: info.words },
                ]}
              />
              <FormField label={t('banking:chequePrint.payee')} required>
                <Input value={payee} maxLength={CHEQUE_PAYEE_MAX} autoComplete="off" onChange={(e) => setPayee(e.target.value)} />
              </FormField>
              <Checkbox label={t('banking:chequePrint.accountPayee')} checked={accountPayee} onChange={(e) => setAccountPayee(e.target.checked)} />
            </>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={print.isPending} onClick={onClose}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="submit" loading={print.isPending} disabled={!info || payee.trim() === ''}>
              {last ? t('banking:chequePrint.again') : t('banking:chequePrint.action')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
