import type { CompanyMonthListBody, PortalMonthsView } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { MonthListFields } from './MonthListFields.js';
import type { MonthListValue } from './MonthListFields.js';
import { useInvalidatePapers } from '../../entities/customer-paper/index.js';
import { setCompanyMonthList } from '../../shared/api/customerPortal.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, RadioCards, toast } from '../../shared/ui/index.js';

const MODES = ['firm', 'own', 'off'] as const;

/** One customer that differs: the firm's list, a list of their own, or nothing asked at all. */
export function CompanyMonthListDialog({ companyId, list, open, onClose }: { companyId: string; list: NonNullable<PortalMonthsView['list']>; open: boolean; onClose: () => void }) {
  const { t } = useAppTranslation(['portal', 'common']);
  const invalidate = useInvalidatePapers();
  const [mode, setMode] = useState<(typeof MODES)[number]>(list.mode);
  const [value, setValue] = useState<MonthListValue>(list);
  const save = useMutation({ mutationFn: (body: CompanyMonthListBody) => setCompanyMonthList(companyId, body), onSuccess: () => invalidate() });
  const { reset } = save;
  useEffect(() => {
    if (!open) return;
    setMode(list.mode);
    setValue({ kinds: list.kinds, dueDay: list.dueDay, startMonth: list.startMonth });
    reset();
  }, [open, list, reset]);

  async function submit() {
    try {
      await save.mutateAsync(mode === 'own' ? { mode, ...value } : { mode });
    } catch {
      return; // Shown in the dialog.
    }
    toast({ tone: 'success', title: t('portal:monthList.saved') });
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !save.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('portal:monthList.oneTitle')}</DialogTitle>
          <DialogDescription>{t('portal:monthList.oneDescription')}</DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-4">
          <RadioCards
            aria-label={t('portal:monthList.oneTitle')}
            columns={1}
            value={mode}
            onValueChange={(next) => setMode(MODES.find((m) => m === next) ?? 'firm')}
            options={MODES.map((m) => ({ value: m, label: t(`portal:monthList.mode.${m}`), description: t(`portal:monthList.modeHint.${m}`) }))}
          />
          {mode === 'own' ? <MonthListFields value={value} disabled={save.isPending} onChange={setValue} /> : null}
          {save.isError ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={save.isPending} onClick={onClose}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={save.isPending} disabled={mode === 'own' && value.kinds.length === 0} onClick={() => void submit()}>
            {t('common:actions.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
