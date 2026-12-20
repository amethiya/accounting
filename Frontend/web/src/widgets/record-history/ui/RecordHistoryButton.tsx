import { History } from 'lucide-react';
import { useState } from 'react';

import { RecordHistoryDrawer } from './RecordHistoryDrawer.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Button } from '../../../shared/ui/index.js';

export interface RecordHistoryButtonProps {
  /** The audit record type: `sales_document`, `purchase_document`, `banking_document` or `expense`. */
  entityType: string;
  /** The document id. Without one (not saved yet) nothing renders. */
  entityId: string | null | undefined;
  hasReviewPanel?: boolean;
}

/**
 * "History" in a detail page's header (T-4712 D1). Fail-closed: shown only with `audit.view` and once the
 * document exists. The server enforces the same permission on the read.
 */
export function RecordHistoryButton({ entityType, entityId, hasReviewPanel }: RecordHistoryButtonProps) {
  const { t } = useAppTranslation('audit');
  const allowed = usePermission('audit.view');
  const [open, setOpen] = useState(false);
  if (!allowed || !entityId) return null;
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <History aria-hidden="true" className="h-4 w-4" />
        {t('history.button')}
      </Button>
      {open ? (
        <RecordHistoryDrawer open={open} onOpenChange={setOpen} entityType={entityType} entityId={entityId} {...(hasReviewPanel ? { hasReviewPanel } : {})} />
      ) : null}
    </>
  );
}
