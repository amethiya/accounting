import type { StatementPartyResponse } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { StatementPartyCombobox } from '../../../entities/statement-party/index.js';
import type { PartyChoice } from '../../../entities/statement-party/index.js';
import { mergeStatementParty } from '../../../shared/api/statement.js';
import { useInvalidateStatement } from '../../../shared/hooks/useInvalidateStatement.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiFieldError, useStatementTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, ConfirmDialog, FormDialog, toast } from '../../../shared/ui/index.js';

/** "Merge into…" (`statement.edit`): pick the target, confirm, and land on the target party. One-way. */
export function MergePartyAction({ party }: { party: StatementPartyResponse }) {
  const { t } = useStatementTranslation();
  const canEdit = usePermission('statement.edit');
  const navigate = useNavigate();
  const invalidate = useInvalidateStatement();
  const [pickOpen, setPickOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [target, setTarget] = useState<PartyChoice | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const mutation = useMutation({ mutationFn: (intoPartyId: string) => mergeStatementParty(party.id, { intoPartyId }) });

  if (!canEdit || party.status !== 'active') return null;

  const targetParty = target?.kind === 'existing' ? target : null;

  async function confirm() {
    if (!targetParty) return;
    try {
      const merged = await mutation.mutateAsync(targetParty.id);
      toast({ tone: 'success', title: t('statement:parties.merge.toast', { name: party.name, target: merged.name }) });
      void invalidate();
      void navigate(`/statement/parties/${merged.id}`);
    } catch (e) {
      // Keep the picker state; say what the server said (e.g. both linked to different Masters parties).
      const message = translateApiFieldError(e, ['intoPartyId']);
      setError(message);
      setPickOpen(true);
      toast({ tone: 'danger', title: message });
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        onClick={() => {
          setError(undefined);
          setPickOpen(true);
        }}
      >
        {t('statement:parties.merge.action')}
      </Button>
      <FormDialog
        open={pickOpen}
        onClose={() => setPickOpen(false)}
        title={t('statement:parties.merge.title', { name: party.name })}
        description={t('statement:parties.merge.description')}
        submitLabel={t('statement:parties.merge.continue')}
        submitVariant="danger"
        notice={error ? <Alert tone="danger" title={error} /> : null}
        initialValues={{ target }}
        onSubmit={(_, { values }) => {
          setTarget(values.target);
          setPickOpen(false);
          setConfirmOpen(true);
        }}
        fields={[
          {
            name: 'target',
            type: 'custom',
            label: t('statement:parties.merge.label'),
            required: true,
            // Merging needs a party that is already here, not a new name.
            validation: { custom: (value) => (value && (value as PartyChoice).kind !== 'existing' ? t('statement:parties.merge.placeholder') : undefined) },
            render: ({ value, onChange }) => (
              <StatementPartyCombobox
                value={value as PartyChoice | null}
                excludeId={party.id}
                aria-label={t('statement:parties.merge.label')}
                placeholder={t('statement:parties.merge.placeholder')}
                onChange={onChange}
              />
            ),
          },
        ]}
      />
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        tone="danger"
        title={t('statement:parties.merge.confirmTitle', { name: party.name, target: targetParty?.name ?? t('statement:parties.merge.fallbackTarget') })}
        description={t('statement:parties.merge.confirmBody', { target: targetParty?.name ?? t('statement:parties.merge.fallbackTarget') })}
        confirmLabel={t('statement:parties.merge.confirm')}
        onConfirm={confirm}
      />
    </>
  );
}
