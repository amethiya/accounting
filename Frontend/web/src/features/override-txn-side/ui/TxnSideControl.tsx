import type { StatementSide, StatementTxnResponse } from '@books/shared';
import { useMutation } from '@tanstack/react-query';

import { updateStatementTxnSide } from '../../../shared/api/statement.js';
import { useInvalidateStatement } from '../../../shared/hooks/useInvalidateStatement.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { enumLabel, translateApiError, useStatementTranslation } from '../../../shared/i18n/index.js';
import { SegmentedControl, toast } from '../../../shared/ui/index.js';

/** The per-row Purchase/Sales override (`statement.edit`). Setting it back to the direction default removes "(changed)". */
export function TxnSideControl({ txn }: { txn: StatementTxnResponse }) {
  const { t } = useStatementTranslation();
  const canEdit = usePermission('statement.edit');
  const invalidate = useInvalidateStatement();
  const mutation = useMutation({
    mutationFn: (side: StatementSide) => updateStatementTxnSide(txn.id, side),
    onSuccess: () => void invalidate(),
    onError: (error) => toast({ tone: 'danger', title: translateApiError(error) }),
  });
  if (!canEdit) return null;
  const options = [
    { value: 'purchase', label: enumLabel(t, 'statementSide', 'purchase') },
    { value: 'sales', label: enumLabel(t, 'statementSide', 'sales') },
  ];
  const locked = txn.postedAt !== null;
  return (
    <div className="flex flex-col gap-1.5" {...(locked ? { title: t('statement:posting.locked.row') } : {})}>
      <span className="text-sm text-text-muted" id={`side-${txn.id}`}>
        {t('statement:txns.side.label')}
      </span>
      <SegmentedControl
        aria-label={t('statement:txns.side.label')}
        options={options}
        value={txn.side}
        onValueChange={(v) => {
          if (!locked && v !== txn.side && !mutation.isPending) mutation.mutate(v as StatementSide);
        }}
        aria-disabled={locked}
        className={mutation.isPending || locked ? 'pointer-events-none opacity-60' : ''}
      />
      <p className="text-xs text-text-muted">{locked ? t('statement:posting.locked.row') : t('statement:txns.side.hint')}</p>
    </div>
  );
}
