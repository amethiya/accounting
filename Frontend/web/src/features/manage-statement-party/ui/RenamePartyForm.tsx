import type { StatementPartyResponse } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { useState } from 'react';

import { updateStatementParty } from '../../../shared/api/statement.js';
import { useInvalidateStatement } from '../../../shared/hooks/useInvalidateStatement.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { encodeFieldIssue, translateApiFieldError, translateFieldToken, useStatementTranslation } from '../../../shared/i18n/index.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Button, FormField, Input, toast } from '../../../shared/ui/index.js';

/** The party name with an inline "Rename" (`statement.edit`). The old name stays as an alias server-side, so old narrations still resolve. */
export function RenamePartyForm({ party }: { party: StatementPartyResponse }) {
  const { t } = useStatementTranslation();
  const canEdit = usePermission('statement.edit');
  const invalidate = useInvalidateStatement();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(party.name);
  const [error, setError] = useState<string | undefined>(undefined);

  const mutation = useMutation({
    mutationFn: () => updateStatementParty(party.id, { name: name.trim() }),
    onSuccess: (updated) => {
      toast({ tone: 'success', title: t('statement:parties.rename.toast', { name: updated.name }) });
      setEditing(false);
      void invalidate();
    },
    onError: (e) => setError(translateApiFieldError(e, ['name'])),
  });

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="break-words text-xl font-semibold text-text">{party.name}</h2>
        {canEdit && party.status === 'active' ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setName(party.name);
              setError(undefined);
              setEditing(true);
            }}
          >
            <Pencil aria-hidden="true" className="h-4 w-4" />
            {t('statement:parties.rename.action')}
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-2 sm:flex-row sm:items-start"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim().length < 2) {
          setError(translateFieldToken(encodeFieldIssue({ code: 'TOO_SHORT', params: { min: 2 } })));
          return;
        }
        mutation.mutate();
      }}
    >
      <FormField label={t('statement:parties.rename.label')} className="w-full sm:max-w-sm" {...withDefined('error', error)}>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoFocus />
      </FormField>
      <div className="flex gap-2 sm:mt-[1.6rem]">
        <Button type="submit" loading={mutation.isPending}>
          {t('common:actions.save')}
        </Button>
        <Button type="button" variant="secondary" onClick={() => setEditing(false)} disabled={mutation.isPending}>
          {t('common:actions.cancel')}
        </Button>
      </div>
    </form>
  );
}
