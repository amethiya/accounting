import { useState } from 'react';

import { useSetGodownStatus } from '../../../entities/godown/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useInventoryTranslation } from '../../../shared/i18n/index.js';
import { Button, ConfirmDialog, toast } from '../../../shared/ui/index.js';

export interface ChangeGodownStatusActionProps {
  id: string;
  name: string;
  status: 'active' | 'inactive';
}

/**
 * Deactivate / Activate a godown (T-1207 D5). Gated by `inventory.delete`, fail-closed: renders
 * nothing when the key is not held. Deactivate confirms first; a refusal from the server
 * (`INVENTORY_GODOWN_DEFAULT_LOCKED`, `INVENTORY_GODOWN_HAS_STOCK`) is shown translated inside the
 * dialog and the dialog stays open.
 */
export function ChangeGodownStatusAction({ id, name, status }: ChangeGodownStatusActionProps) {
  const { t } = useInventoryTranslation();
  const canDelete = usePermission('inventory.delete');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mutation = useSetGodownStatus();

  if (!canDelete) return null;

  async function run(next: 'active' | 'inactive') {
    setError(null);
    try {
      await mutation.mutateAsync({ id, status: next });
      toast({
        tone: 'success',
        title: next === 'active' ? t('inventory:godown.toast.activated', { name }) : t('inventory:godown.toast.deactivated', { name }),
      });
    } catch (caught) {
      const text = translateApiError(caught);
      setError(text);
      toast({ tone: 'danger', title: t('inventory:godown.toast.statusFailed', { name }), description: text });
      throw caught;
    }
  }

  if (status === 'inactive') {
    return (
      <Button type="button" size="sm" variant="secondary" loading={mutation.isPending} onClick={() => void run('active').catch(() => undefined)}>
        {t('common:actions.activate')}
      </Button>
    );
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="danger"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        {t('common:actions.deactivate')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('inventory:godown.confirm.deactivate.title', { name })}
        description={
          error ? (
            <span role="alert" className="text-danger">
              {error}
            </span>
          ) : (
            t('inventory:godown.confirm.deactivate.body')
          )
        }
        confirmLabel={t('common:actions.deactivate')}
        tone="danger"
        onConfirm={() => run('inactive')}
      />
    </>
  );
}
