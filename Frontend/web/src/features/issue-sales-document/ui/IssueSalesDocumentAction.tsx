import type { SalesDocumentDetail } from '@books/shared';
import { useState } from 'react';

import { IssueSalesDocumentDialog } from './IssueSalesDocumentDialog.js';
import type { SalesOrderLikeType } from '../../../shared/api/sales.js';
import { useSalesTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, toast } from '../../../shared/ui/index.js';
import { useIssueSalesDocument } from '../model/useIssueSalesDocument.js';

/** Who may issue directly: quotation, proforma and order need `sales.create` (Q-SAL-14 A); a challan moves stock and needs `sales.approve` (Q-SAL-13 A). */
export const ISSUE_PERMISSION = {
  quotation: 'sales.create',
  proforma_invoice: 'sales.create',
  sales_order: 'sales.create',
  delivery_challan: 'sales.approve',
} as const satisfies Record<SalesOrderLikeType, 'sales.create' | 'sales.approve'>;

export interface IssueSalesDocumentActionProps {
  type: SalesOrderLikeType;
  doc: SalesDocumentDetail;
  onIssued: (result: { document: SalesDocumentDetail; warnings: SalesDocumentDetail['issues']['warnings'] }) => void;
  /** The server says the document moved on (a version conflict): the page reloads it. */
  onStale: () => void;
  onSubmitInstead?: (() => Promise<void>) | undefined;
}

/** "Issue" on a draft: the confirmation, then the issue call. */
export function IssueSalesDocumentAction({ type, doc, onIssued, onStale, onSubmitInstead }: IssueSalesDocumentActionProps) {
  const { t } = useSalesTranslation();
  const [open, setOpen] = useState(false);
  const mutation = useIssueSalesDocument(type);

  async function confirm() {
    try {
      const result = await mutation.mutateAsync({ id: doc.id, expectedVersion: doc.version });
      toast({ tone: 'success', title: t(`sales:toast.issued.${type}`, { number: result.document.number ?? '' }) });
      onIssued(result);
    } catch (error) {
      onStale();
      throw error;
    }
  }

  return (
    <Can permission={ISSUE_PERMISSION[type]}>
      <Button type="button" onClick={() => setOpen(true)}>
        {t('sales:actions.issue')}
      </Button>
      <IssueSalesDocumentDialog open={open} onOpenChange={setOpen} type={type} doc={doc} warnings={doc.issues.warnings} onConfirm={confirm} onSubmitInstead={onSubmitInstead} />
    </Can>
  );
}
