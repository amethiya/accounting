import type { TxnSelection } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { ApiError } from '../../../shared/api/client.js';
import { unassignStatementTxns } from '../../../shared/api/statement.js';
import { useInvalidateStatement } from '../../../shared/hooks/useInvalidateStatement.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useStatementTranslation } from '../../../shared/i18n/index.js';
import { formatCount } from '../../../shared/lib/format-count.js';
import { Button, ConfirmDialog, toast } from '../../../shared/ui/index.js';

export interface UnassignTxnsActionProps {
  fromPartyId: string;
  selection: TxnSelection;
  count: number;
  /** Clears the selection after success or when the server says it went stale. */
  onDone: () => void;
  label?: ReactNode;
  variant?: 'secondary' | 'outline' | 'danger';
  /** Skip the confirmation (a single row from the detail panel still confirms; the bulk bar always does). */
  size?: 'sm' | 'md';
  /** When set the button is disabled and this is its tooltip (posted rows can't be removed, T-0807 D5). */
  disabledReason?: string | undefined;
}

/** "Remove from party" (`statement.edit`): confirms, then moves the rows back to Unassigned. */
export function UnassignTxnsAction({
  fromPartyId,
  selection,
  count,
  onDone,
  label,
  variant = 'secondary',
  size = 'md',
  disabledReason,
}: UnassignTxnsActionProps) {
  const { t } = useStatementTranslation();
  const canEdit = usePermission('statement.edit');
  const invalidate = useInvalidateStatement();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({ mutationFn: () => unassignStatementTxns({ fromPartyId, selection }) });

  if (!canEdit) return null;

  async function confirm() {
    try {
      const result = await mutation.mutateAsync();
      toast({
        tone: 'success',
        title: t('statement:txns.unassign.toast', { count: result.count, n: formatCount(result.count) }),
      });
      onDone();
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) onDone();
    } finally {
      void invalidate();
    }
  }

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={disabledReason !== undefined}
        {...(disabledReason ? { title: disabledReason } : {})}
        onClick={() => setOpen(true)}
      >
        {label ?? t('statement:txns.unassign.action')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('statement:txns.unassign.confirmTitle', { count, n: formatCount(count) })}
        description={t('statement:txns.unassign.confirmBody')}
        confirmLabel={t('statement:txns.unassign.confirm')}
        onConfirm={confirm}
      />
    </>
  );
}
