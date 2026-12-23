import type { PartnerDetail } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useInvalidatePartners } from '../../entities/partner/index.js';
import { updatePartner } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Button, ConfirmDialog, toast } from '../../shared/ui/index.js';

/** Suspend an active partner, or bring a suspended or closed one back. Platform staff only; nothing is ever deleted. */
export function PartnerStatusButton({ partner }: { partner: PartnerDetail }) {
  const { t } = useAppTranslation(['partners', 'common']);
  const invalidate = useInvalidatePartners();
  const [confirm, setConfirm] = useState(false);
  const active = partner.status === 'active';
  const change = useMutation({
    mutationFn: () => updatePartner(partner.id, { status: active ? 'suspended' : 'active' }),
    onSuccess: () => toast({ tone: 'success', title: active ? t('partners:suspend.done') : t('partners:suspend.reactivated') }),
    onError: (e) => toast({ tone: 'danger', title: translateApiError(e) }),
    onSettled: () => {
      setConfirm(false);
      void invalidate();
    },
  });
  return (
    <>
      <Button type="button" variant="outline" loading={change.isPending} onClick={() => (active ? setConfirm(true) : change.mutate())}>
        {active ? t('partners:suspend.action') : t('partners:suspend.reactivate')}
      </Button>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        tone="danger"
        title={t('partners:suspend.title', { name: partner.name })}
        description={t('partners:suspend.body')}
        confirmLabel={t('partners:suspend.action')}
        cancelLabel={t('common:actions.cancel')}
        pending={change.isPending}
        onConfirm={() => change.mutate()}
      />
    </>
  );
}
