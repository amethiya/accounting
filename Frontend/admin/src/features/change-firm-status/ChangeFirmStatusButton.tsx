import type { AdminFirmDetail } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useInvalidateCustomers } from '../../entities/customer/index.js';
import { setFirmStatus } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Button, ConfirmDialog, toast } from '../../shared/ui/index.js';

/** Stops a firm's people from opening their clients' books, or lets them back in. Nothing is deleted. */
export function ChangeFirmStatusButton({ firm }: { firm: Pick<AdminFirmDetail, 'id' | 'name' | 'status' | 'clientCount'> }) {
  const { t } = useAppTranslation(['customers', 'common']);
  const invalidate = useInvalidateCustomers();
  const [asking, setAsking] = useState(false);
  const active = firm.status === 'active';
  const change = useMutation({
    mutationFn: () => setFirmStatus(firm.id, active ? 'suspended' : 'active'),
    onSuccess: () => toast({ tone: 'success', title: t(active ? 'customers:firm.stopped' : 'customers:firm.allowed', { name: firm.name }) }),
    onError: (e) => toast({ tone: 'danger', title: translateApiError(e) }),
    onSettled: () => {
      setAsking(false);
      void invalidate();
    },
  });
  return (
    <>
      <Button type="button" variant="outline" loading={change.isPending} onClick={() => (active ? setAsking(true) : change.mutate())}>
        {t(active ? 'customers:firm.stop' : 'customers:firm.allow')}
      </Button>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        tone="danger"
        title={t('customers:firm.stopTitle', { name: firm.name })}
        description={t('customers:firm.stopBody')}
        confirmLabel={t('customers:firm.stop')}
        cancelLabel={t('common:actions.cancel')}
        pending={change.isPending}
        onConfirm={() => change.mutate()}
      />
    </>
  );
}
