import { useMakeGodownDefault } from '../../../entities/godown/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useInventoryTranslation } from '../../../shared/i18n/index.js';
import { Button, toast } from '../../../shared/ui/index.js';

export interface MakeDefaultGodownActionProps {
  id: string;
  name: string;
  isDefault: boolean;
  status: 'active' | 'inactive';
}

/** "Make default" (T-1207 D5). Gated by `inventory.edit`; hidden for the current default and for an inactive godown. */
export function MakeDefaultGodownAction({ id, name, isDefault, status }: MakeDefaultGodownActionProps) {
  const { t } = useInventoryTranslation();
  const canEdit = usePermission('inventory.edit');
  const mutation = useMakeGodownDefault();
  if (!canEdit || isDefault || status !== 'active') return null;

  async function run() {
    try {
      await mutation.mutateAsync(id);
      toast({ tone: 'success', title: t('inventory:godown.toast.madeDefault', { name }) });
    } catch (caught) {
      toast({ tone: 'danger', title: t('inventory:godown.toast.defaultFailed', { name }), description: translateApiError(caught) });
    }
  }

  return (
    <Button type="button" size="sm" variant="secondary" loading={mutation.isPending} onClick={() => void run()}>
      {t('inventory:godown.makeDefault')}
    </Button>
  );
}
