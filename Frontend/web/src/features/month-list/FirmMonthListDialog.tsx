import type { FirmMonthList } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { MonthListFields } from './MonthListFields.js';
import { useFirmMonthList, useInvalidatePapers } from '../../entities/customer-paper/index.js';
import { setFirmMonthList } from '../../shared/api/customerPortal.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, Checkbox, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, toast } from '../../shared/ui/index.js';

/** What the firm asks of every customer each month. Turning it off stops the list and the reminders for all of them. */
export function FirmMonthListDialog({ firmId, open, onClose }: { firmId: string; open: boolean; onClose: () => void }) {
  const { t } = useAppTranslation(['portal', 'common']);
  const { data } = useFirmMonthList(firmId);
  const invalidate = useInvalidatePapers();
  const [list, setList] = useState<FirmMonthList | null>(null);
  const save = useMutation({ mutationFn: (body: FirmMonthList) => setFirmMonthList(firmId, body), onSuccess: () => invalidate() });
  const { reset } = save;
  useEffect(() => {
    if (!open || !data) return;
    // Somebody who opens this for the first time wants to turn it on.
    setList({ enabled: true, kinds: data.kinds, dueDay: data.dueDay, startMonth: data.startMonth });
    reset();
  }, [open, data, reset]);
  if (!list || !data) return null;

  async function submit() {
    if (!list) return;
    try {
      await save.mutateAsync(list);
    } catch {
      return; // Shown in the dialog.
    }
    toast({ tone: 'success', title: t(list.enabled ? 'portal:monthList.saved' : 'portal:monthList.savedOff') });
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !save.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('portal:monthList.title')}</DialogTitle>
          <DialogDescription>{t('portal:monthList.description')}</DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-4">
          <Checkbox label={t('portal:monthList.enabled')} hint={t('portal:monthList.enabledHint')} checked={list.enabled} disabled={save.isPending} onChange={(e) => setList({ ...list, enabled: e.target.checked })} />
          {list.enabled ? <MonthListFields value={list} disabled={save.isPending} onChange={(value) => setList({ ...list, ...value })} /> : null}
          {data.different > 0 ? <Alert tone="info" title={t('portal:monthList.different', { count: data.different })} /> : null}
          {save.isError ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={save.isPending} onClick={onClose}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={save.isPending} disabled={list.kinds.length === 0} onClick={() => void submit()}>
            {t('common:actions.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
