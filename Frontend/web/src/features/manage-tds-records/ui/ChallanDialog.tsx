import type { TdsDepositView } from '@books/shared';
import { useState } from 'react';

import { useSetTdsChallan } from '../../../entities/tds/index.js';
import { translateApiError, useTdsTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, toast } from '../../../shared/ui/index.js';

/** The two numbers on the bank's receipt. The quarterly return cannot be prepared without them. */
export function ChallanDialog({ deposit, onClose }: { deposit: TdsDepositView; onClose: () => void }) {
  const { t } = useTdsTranslation();
  const save = useSetTdsChallan();
  const [bsrCode, setBsrCode] = useState(deposit.bsrCode ?? '');
  const [challanSerial, setSerial] = useState(deposit.challanSerial ?? '');
  const [touched, setTouched] = useState(false);
  const bsrOk = /^\d{7}$/.test(bsrCode);
  const serialOk = /^\d{1,5}$/.test(challanSerial);

  async function submit() {
    setTouched(true);
    if (!bsrOk || !serialOk) return;
    try {
      await save.mutateAsync({ id: deposit.id, body: { bsrCode, challanSerial } });
      onClose();
      toast({ tone: 'success', title: t('tds:challan.done') });
    } catch {
      // shown through save.error
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('tds:challan.title')}</DialogTitle>
          <DialogDescription>{t('tds:challan.description')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {save.error ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
          <FormField label={t('tds:pay.bsr')} required {...(touched && !bsrOk ? { error: t('tds:pay.error.bsr') } : {})}>
            <Input value={bsrCode} inputMode="numeric" maxLength={7} onChange={(e) => setBsrCode(e.target.value.trim())} />
          </FormField>
          <FormField label={t('tds:pay.serial')} required {...(touched && !serialOk ? { error: t('tds:pay.error.serial') } : {})}>
            <Input value={challanSerial} inputMode="numeric" maxLength={5} onChange={(e) => setSerial(e.target.value.trim())} />
          </FormField>
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose} disabled={save.isPending}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={save.isPending} onClick={() => void submit()}>
            {t('tds:challan.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
