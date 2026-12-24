import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useInvalidateInventoryDocs } from '../../../entities/inventory-doc/index.js';
import { discardInventoryDoc } from '../../../shared/api/inventory.js';
import type { InventoryDocKind } from '../../../shared/api/inventory.js';
import { translateApiError, useInventoryTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, ConfirmDialog, toast } from '../../../shared/ui/index.js';

export interface DiscardInventoryDocActionProps {
  kind: InventoryDocKind;
  doc: { id: string; version: number };
  onDiscarded: () => void;
  onStale: () => void;
}

/** "Discard draft" (`inventory.edit`): drops an unposted draft that is not under review, behind a danger confirmation. */
export function DiscardInventoryDocAction({ kind, doc, onDiscarded, onStale }: DiscardInventoryDocActionProps) {
  const { t } = useInventoryTranslation();
  const invalidate = useInvalidateInventoryDocs();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({ mutationFn: () => discardInventoryDoc(kind, doc.id, doc.version) });

  async function confirm() {
    try {
      await mutation.mutateAsync();
      toast({ tone: 'success', title: t('inventory:docs.toast.discarded') });
      onDiscarded();
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
      onStale();
    } finally {
      void invalidate();
    }
  }

  return (
    <Can permission="inventory.edit">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {t('inventory:docs.action.discard')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        tone="danger"
        title={t('inventory:docs.discard.title')}
        description={t('inventory:docs.discard.body')}
        confirmLabel={t('inventory:docs.discard.confirm')}
        onConfirm={confirm}
      />
    </Can>
  );
}
