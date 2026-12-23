import { TDS_CERTIFICATE_FORM, TDS_STATEMENT_FORM } from '@books/shared';
import type { TdsHeldEntry } from '@books/shared';
import { useState } from 'react';

import { useSetTdsHeldProof } from '../../../entities/tds/index.js';
import { translateApiError, useTdsTranslation } from '../../../shared/i18n/index.js';
import { todayIso } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { Alert, Button, Checkbox, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, toast } from '../../../shared/ui/index.js';

/** The two proofs that let the tax be claimed: the customer's certificate, and the line in the yearly tax statement. */
export function HeldProofDialog({ entry, onClose }: { entry: TdsHeldEntry; onClose: () => void }) {
  const { t } = useTdsTranslation();
  const save = useSetTdsHeldProof();
  const [number, setNumber] = useState(entry.certificateNumber ?? '');
  const [date, setDate] = useState(entry.certificateDate ?? '');
  const [tan, setTan] = useState(entry.customerTan ?? '');
  const [inStatement, setInStatement] = useState(entry.inTaxStatement);
  const [touched, setTouched] = useState(false);
  const tanOk = tan === '' || /^[A-Z]{4}\d{5}[A-Z]$/.test(tan);
  const dateOk = date === '' || date <= todayIso();

  async function submit() {
    setTouched(true);
    if (!tanOk || !dateOk) return;
    try {
      await save.mutateAsync({ id: entry.id, body: { customerTan: tan || null, certificateNumber: number.trim() || null, certificateDate: date || null, inTaxStatement: inStatement } });
      onClose();
      toast({ tone: 'success', title: t('tds:held.proof.saved') });
    } catch {
      // shown through save.error
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('tds:held.proof.title')}</DialogTitle>
          <DialogDescription>{t('tds:held.proof.description', { party: entry.partyName, tax: formatMoney(entry.tax) })}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {save.error ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label={t('tds:held.proof.number')} hint={t('tds:held.proof.numberHint', { form: TDS_CERTIFICATE_FORM })}>
              <Input value={number} maxLength={40} onChange={(e) => setNumber(e.target.value)} />
            </FormField>
            <FormField label={t('tds:held.proof.date')} {...(touched && !dateOk ? { error: t('tds:held.error.future') } : {})}>
              <Input type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} />
            </FormField>
          </div>
          <FormField label={t('tds:held.proof.tan')} hint={t('tds:held.proof.tanHint')} {...(touched && !tanOk ? { error: t('tds:held.error.tan') } : {})}>
            <Input value={tan} maxLength={10} onChange={(e) => setTan(e.target.value.trim().toUpperCase())} />
          </FormField>
          <Checkbox checked={inStatement} onChange={(e) => setInStatement(e.target.checked)} label={t('tds:held.proof.inStatement', { form: TDS_STATEMENT_FORM })} />
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={save.isPending} onClick={() => void submit()}>
            {t('tds:held.proof.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
