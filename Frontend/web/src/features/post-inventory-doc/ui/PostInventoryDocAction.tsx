import { useState } from 'react';

import { PostInventoryDocDialog } from './PostInventoryDocDialog.js';
import type { PostSummary } from './PostInventoryDocDialog.js';
import type { InventoryDocKind } from '../../../shared/api/inventory.js';
import { useInventoryTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, toast } from '../../../shared/ui/index.js';
import { usePostInventoryDoc } from '../model/usePostInventoryDoc.js';

export interface PostInventoryDocActionProps {
  kind: InventoryDocKind;
  doc: { id: string; version: number };
  summary: PostSummary;
  onPosted: (number: string | null) => void;
  /** The server says the document moved on (a version conflict): the page reloads it. */
  onStale: () => void;
  onSubmitInstead?: (() => Promise<void>) | undefined;
}

/** "Post" on a draft (`inventory.approve`): a confirmation, then the post call. */
export function PostInventoryDocAction({ kind, doc, summary, onPosted, onStale, onSubmitInstead }: PostInventoryDocActionProps) {
  const { t } = useInventoryTranslation();
  const [open, setOpen] = useState(false);
  const mutation = usePostInventoryDoc(kind);

  async function confirm() {
    try {
      const result = await mutation.mutateAsync({ id: doc.id, expectedVersion: doc.version });
      toast({ tone: 'success', title: t('inventory:docs.toast.posted', { number: result.doc.number ?? '' }) });
      onPosted(result.doc.number);
    } catch (error) {
      // A review-required answer is handled inside the dialog; anything else reloads the document.
      onStale();
      throw error;
    }
  }

  return (
    <Can permission="inventory.approve">
      <Button type="button" onClick={() => setOpen(true)}>
        {t('inventory:docs.action.post')}
      </Button>
      <PostInventoryDocDialog open={open} onOpenChange={setOpen} summary={summary} onConfirm={confirm} onSubmitInstead={onSubmitInstead} />
    </Can>
  );
}
