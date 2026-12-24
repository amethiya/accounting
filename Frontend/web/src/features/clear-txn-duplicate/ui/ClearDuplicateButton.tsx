import type { StatementTxnResponse } from '@books/shared';
import { useMutation } from '@tanstack/react-query';

import { clearStatementTxnDuplicate } from '../../../shared/api/statement.js';
import { useInvalidateStatement } from '../../../shared/hooks/useInvalidateStatement.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useStatementTranslation } from '../../../shared/i18n/index.js';
import { Button, toast } from '../../../shared/ui/index.js';

/** "Not a duplicate" (`statement.edit`): clears the flag so the row joins the unassigned list. */
export function ClearDuplicateButton({ txn, onCleared }: { txn: StatementTxnResponse; onCleared?: () => void }) {
  const { t } = useStatementTranslation();
  const canEdit = usePermission('statement.edit');
  const invalidate = useInvalidateStatement();
  const mutation = useMutation({
    mutationFn: () => clearStatementTxnDuplicate(txn.id),
    onSuccess: () => {
      toast({ tone: 'success', title: t('statement:txns.duplicate.toast') });
      void invalidate();
      onCleared?.();
    },
    onError: (error) => toast({ tone: 'danger', title: translateApiError(error) }),
  });
  if (!canEdit || !txn.duplicateOf) return null;
  return (
    <Button
      type="button"
      variant="secondary"
      loading={mutation.isPending}
      disabled={txn.postedAt !== null}
      {...(txn.postedAt !== null ? { title: t('statement:posting.locked.row') } : {})}
      onClick={() => mutation.mutate()}
    >
      {t('statement:txns.duplicate.clear')}
    </Button>
  );
}
