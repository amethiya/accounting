import { useState } from 'react';

import { useSetMasterStatus } from '../../../entities/master/index.js';
import type { MasterResource } from '../../../shared/api/masters.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useMastersTranslation } from '../../../shared/i18n/index.js';
import { Button, ConfirmDialog, toast } from '../../../shared/ui/index.js';

export interface ChangeMasterStatusActionProps<R extends MasterResource> {
  resource: R;
  id: string;
  status: 'active' | 'inactive';
  isSystem: boolean;
  /** The record's display name/code, used in the confirm prompt and toasts. */
  label: string;
  onChanged?: () => void;
}

/**
 * The Deactivate/Activate footer action on a masters detail panel (T-0311
 * WP-E1). Gated by `masters.delete`, fail-closed — renders nothing for an
 * unheld or unknown permission (never disabled-and-visible). Hidden
 * entirely for a system row, since the server would 409 it anyway.
 * Deactivate confirms through a danger `ConfirmDialog`; Activate needs none.
 */
export function ChangeMasterStatusAction<R extends MasterResource>({
  resource,
  id,
  status,
  isSystem,
  label,
  onChanged,
}: ChangeMasterStatusActionProps<R>) {
  const { t } = useMastersTranslation();
  const canDelete = usePermission('masters.delete');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const mutation = useSetMasterStatus(resource);

  if (!canDelete || isSystem) {
    return null;
  }

  async function run(nextStatus: 'active' | 'inactive') {
    try {
      await mutation.mutateAsync({ id, status: nextStatus });
      toast({
        tone: 'success',
        title: nextStatus === 'active' ? t('masters:common.toast.activated', { name: label }) : t('masters:common.toast.deactivated', { name: label }),
      });
      onChanged?.();
    } catch (error) {
      toast({
        tone: 'danger',
        title:
          nextStatus === 'active'
            ? t('masters:common.toast.activateFailed', { name: label })
            : t('masters:common.toast.deactivateFailed', { name: label }),
        description: translateApiError(error),
      });
    }
  }

  if (status === 'active') {
    return (
      <>
        <Button type="button" variant="danger" onClick={() => setConfirmOpen(true)}>
          {t('common:actions.deactivate')}
        </Button>
        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={t('masters:common.confirm.deactivate.title', { name: label })}
          description={resource === 'parties' ? t('masters:common.confirm.deactivate.partyBody') : t('masters:common.confirm.deactivate.body')}
          confirmLabel={t('common:actions.deactivate')}
          tone="danger"
          onConfirm={() => run('inactive')}
        />
      </>
    );
  }

  return (
    <Button type="button" variant="secondary" loading={mutation.isPending} onClick={() => void run('active')}>
      {t('common:actions.activate')}
    </Button>
  );
}
