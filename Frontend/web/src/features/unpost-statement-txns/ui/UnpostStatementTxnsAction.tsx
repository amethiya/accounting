import type { TxnSelection } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { unpostStatementTxns } from '../../../shared/api/statement.js';
import { useInvalidateStatement } from '../../../shared/hooks/useInvalidateStatement.js';
import { useStatementTranslation } from '../../../shared/i18n/index.js';
import { formatCount } from '../../../shared/lib/format-count.js';
import { Button, Can, ReasonDialog, toast } from '../../../shared/ui/index.js';

export interface UnpostStatementTxnsActionProps {
  /** Only posted rows: the caller narrows an ids selection, or adds `posting: 'posted'` to a filter. */
  selection: TxnSelection;
  count: number;
  onDone: () => void;
}

/** "Unpost" (`statement.approve` and `accounting.delete`): voids the rows' vouchers with a written reason. */
export function UnpostStatementTxnsAction({ selection, count, onDone }: UnpostStatementTxnsActionProps) {
  const { t } = useStatementTranslation();
  const invalidate = useInvalidateStatement();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({ mutationFn: (reason: string) => unpostStatementTxns({ selection, reason }) });
  const disabled = count === 0;

  async function submit(reason: string) {
    try {
      const result = await mutation.mutateAsync(reason);
      toast({ tone: 'success', title: t('statement:posting.unpost.toast', { count: result.count, n: formatCount(result.count) }) });
      onDone();
    } finally {
      void invalidate();
    }
  }

  return (
    <Can permission="statement.approve">
      <Can permission="accounting.delete">
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          {...(disabled ? { title: t('statement:posting.locked.noPostedSelected') } : {})}
          onClick={() => setOpen(true)}
        >
          {t('statement:posting.action.unpost')}
        </Button>
        <ReasonDialog
          open={open}
          onOpenChange={setOpen}
          tone="danger"
          title={t('statement:posting.unpost.title', { count, n: formatCount(count) })}
          description={t('statement:posting.unpost.body')}
          reasonLabel={t('statement:posting.unpost.reason')}
          confirmLabel={t('statement:posting.unpost.confirm')}
          cancelLabel={t('common:actions.cancel')}
          onSubmit={submit}
        />
      </Can>
    </Can>
  );
}
