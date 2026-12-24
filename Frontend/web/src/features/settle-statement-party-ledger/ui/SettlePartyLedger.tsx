import type { StatementPartyResponse } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { LedgerCombobox } from '../../../entities/ledger/index.js';
import type { LedgerOption } from '../../../entities/ledger/index.js';
import { settleStatementPartyLedger } from '../../../shared/api/statement.js';
import { useInvalidateStatement } from '../../../shared/hooks/useInvalidateStatement.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useStatementTranslation } from '../../../shared/i18n/index.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Button, FormField, toast } from '../../../shared/ui/index.js';

/**
 * "Settle to a ledger" (T-0807 D7, `statement.edit` and `masters.view`): a ledger picker for a party
 * that is neither linked to Masters nor settled yet. The server refuses party-control and Duties &
 * Taxes ledgers; its answer is shown in place, translated.
 */
export function SettlePartyLedger({ party }: { party: StatementPartyResponse }) {
  const { t } = useStatementTranslation();
  const canEdit = usePermission('statement.edit');
  const canViewMasters = usePermission('masters.view');
  const invalidate = useInvalidateStatement();
  const [ledger, setLedger] = useState<LedgerOption | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);

  const mutation = useMutation({
    mutationFn: (target: LedgerOption) => settleStatementPartyLedger(party.id, target.id),
    onSuccess: (updated) => {
      toast({ tone: 'success', title: t('statement:parties.settle.toast', { name: updated.linkedLedger?.name ?? ledger?.name ?? '' }) });
      setLedger(null);
      void invalidate();
    },
    onError: (e) => setError(translateApiError(e)),
  });

  if (!canEdit || !canViewMasters || party.status !== 'active' || party.linkedParty || party.linkedLedger) return null;

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <FormField
        label={t('statement:parties.settle.label')}
        hint={t('statement:parties.settle.hint')}
        className="w-full sm:max-w-sm"
        {...withDefined('error', error)}
      >
        <LedgerCombobox
          value={ledger}
          clearable
          placeholder={t('statement:parties.settle.placeholder')}
          aria-label={t('statement:parties.settle.label')}
          onChange={(next) => {
            setLedger(next);
            setError(undefined);
          }}
        />
      </FormField>
      <Button type="button" disabled={!ledger} loading={mutation.isPending} onClick={() => ledger && mutation.mutate(ledger)}>
        {t('statement:parties.settle.action')}
      </Button>
    </div>
  );
}

/** "Remove ledger" (`statement.edit`): unsettles the party. The server refuses it while rows are posted. */
export function RemovePartyLedger({ party }: { party: StatementPartyResponse }) {
  const { t } = useStatementTranslation();
  const canEdit = usePermission('statement.edit');
  const invalidate = useInvalidateStatement();
  const mutation = useMutation({
    mutationFn: () => settleStatementPartyLedger(party.id, null),
    onSuccess: () => {
      toast({ tone: 'success', title: t('statement:parties.settle.removeToast') });
      void invalidate();
    },
    onError: (e) => toast({ tone: 'danger', title: translateApiError(e) }),
  });
  if (!canEdit || !party.linkedLedger || party.status !== 'active') return null;
  return (
    <Button type="button" variant="secondary" size="sm" loading={mutation.isPending} onClick={() => mutation.mutate()}>
      {t('statement:parties.settle.remove')}
    </Button>
  );
}
