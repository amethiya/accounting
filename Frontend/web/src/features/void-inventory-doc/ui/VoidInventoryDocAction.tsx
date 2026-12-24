import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useInvalidateInventoryDocs } from '../../../entities/inventory-doc/index.js';
import { voidInventoryDoc } from '../../../shared/api/inventory.js';
import type { InventoryDocKind } from '../../../shared/api/inventory.js';
import { useInventoryTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, ReasonDialog, toast } from '../../../shared/ui/index.js';

export interface VoidInventoryDocActionProps {
  kind: InventoryDocKind;
  doc: { id: string; version: number };
  onVoided: () => void;
  /** The server says the document moved on (a version conflict): the page reloads it. */
  onStale: () => void;
}

/** "Void" (`inventory.delete`): a posted document is cancelled with a written reason; it stays on record as voided and its quantities revert. */
export function VoidInventoryDocAction({ kind, doc, onVoided, onStale }: VoidInventoryDocActionProps) {
  const { t } = useInventoryTranslation();
  const invalidate = useInvalidateInventoryDocs();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({ mutationFn: (reason: string) => voidInventoryDoc(kind, doc.id, doc.version, reason) });

  async function submit(reason: string) {
    try {
      await mutation.mutateAsync(reason);
    } catch (error) {
      onStale();
      throw error;
    } finally {
      void invalidate();
    }
    toast({ tone: 'success', title: t('inventory:docs.toast.voided') });
    onVoided();
  }

  return (
    <Can permission="inventory.delete">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {t('inventory:docs.action.void')}
      </Button>
      <ReasonDialog
        open={open}
        onOpenChange={setOpen}
        tone="danger"
        title={t('inventory:docs.void.title')}
        description={t('inventory:docs.void.body')}
        reasonLabel={t('inventory:docs.void.reason')}
        confirmLabel={t('inventory:docs.void.confirm')}
        cancelLabel={t('common:actions.cancel')}
        onSubmit={submit}
      />
    </Can>
  );
}
