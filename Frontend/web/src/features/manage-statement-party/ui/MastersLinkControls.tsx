import { defaultMastersPartyType } from '@books/shared';
import type { StatementPartyResponse } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { MastersPartyPicker, NewMastersPartyFields, useCompanyStateCode } from '../../../entities/statement-party/index.js';
import type { MastersPartyKind, MastersPartyRef } from '../../../entities/statement-party/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { createStatementMastersParty, updateStatementParty } from '../../../shared/api/statement.js';
import { useInvalidateStatement } from '../../../shared/hooks/useInvalidateStatement.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { encodeFieldIssue, enumLabel, translateApiError, translateApiFieldError, translateFieldToken, useStatementTranslation } from '../../../shared/i18n/index.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  toast,
} from '../../../shared/ui/index.js';

function hasIssue(error: unknown, field: string): boolean {
  return error instanceof ApiError && (error.fieldIssues?.[field]?.length ?? 0) > 0;
}

/** "Link to customer/supplier": a Masters-party picker (needs `statement.edit` and `masters.view`), exact matches first. */
export function LinkMastersParty({ party }: { party: StatementPartyResponse }) {
  const { t } = useStatementTranslation();
  const canEdit = usePermission('statement.edit');
  const canViewMasters = usePermission('masters.view');
  const invalidate = useInvalidateStatement();
  const [target, setTarget] = useState<MastersPartyRef | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);

  const mutation = useMutation({
    mutationFn: (ref: MastersPartyRef) => updateStatementParty(party.id, { partyId: ref.id }),
    onSuccess: (updated) => {
      toast({ tone: 'success', title: t('statement:parties.link.toast', { name: updated.linkedParty?.name ?? t('statement:parties.link.fallbackName') }) });
      setTarget(null);
      void invalidate();
    },
    onError: (e) => setError(translateApiFieldError(e, ['partyId'])),
  });

  if (!canEdit || !canViewMasters || party.linkedParty || party.linkedLedger || party.status !== 'active') return null;

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <FormField label={t('statement:parties.link.label')} className="w-full sm:max-w-sm" {...withDefined('error', error)}>
        <MastersPartyPicker
          value={target}
          exactMatches={party.mastersMatches}
          onChange={(next) => {
            setTarget(next);
            setError(undefined);
          }}
        />
      </FormField>
      <Button type="button" disabled={!target} loading={mutation.isPending} onClick={() => target && mutation.mutate(target)}>
        {t('statement:parties.link.action')}
      </Button>
    </div>
  );
}

/** "Unlink" (`statement.edit`): clears the Masters link. No transaction changes. */
export function UnlinkMastersParty({ party }: { party: StatementPartyResponse }) {
  const { t } = useStatementTranslation();
  const canEdit = usePermission('statement.edit');
  const invalidate = useInvalidateStatement();
  const mutation = useMutation({
    mutationFn: () => updateStatementParty(party.id, { partyId: null }),
    onSuccess: () => {
      toast({ tone: 'success', title: t('statement:parties.link.unlinkToast') });
      void invalidate();
    },
    onError: (e) => toast({ tone: 'danger', title: translateApiError(e) }),
  });
  if (!canEdit || !party.linkedParty || party.status !== 'active') return null;
  return (
    <Button type="button" variant="secondary" size="sm" loading={mutation.isPending} onClick={() => mutation.mutate()}>
      {t('statement:parties.link.unlink')}
    </Button>
  );
}

/** "Add to Masters" (`statement.edit` and `masters.create`): the same Type + State form as the assign dialog. */
export function AddToMastersAction({ party }: { party: StatementPartyResponse }) {
  const { t } = useStatementTranslation();
  const canEdit = usePermission('statement.edit');
  const canCreate = usePermission('masters.create');
  const invalidate = useInvalidateStatement();
  const companyState = useCompanyStateCode();
  const [open, setOpen] = useState(false);
  const [typeOverride, setTypeOverride] = useState<MastersPartyKind | null>(null);
  const [stateOverride, setStateOverride] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ banner?: string; stateCode?: string; partyType?: string }>({});

  const partyType = typeOverride ?? defaultMastersPartyType(party.sidesPresent);
  const stateCode = stateOverride ?? companyState;

  const mutation = useMutation({
    mutationFn: () => createStatementMastersParty(party.id, { partyType, stateCode }),
    onSuccess: (updated) => {
      toast({ tone: 'success', title: t('statement:parties.addToMasters.toast', {
          name: updated.name,
          type: enumLabel(t, 'partyType', updated.linkedParty?.partyType ?? partyType),
        }) });
      setOpen(false);
      void invalidate();
    },
    onError: (e) => {
      const stateField = ['mastersParty.stateCode', 'stateCode'].find((key) => hasIssue(e, key));
      const typeField = hasIssue(e, 'partyType') ? 'partyType' : undefined;
      const generalField = ['mastersParty.name', 'mastersParty'].find((key) => hasIssue(e, key));
      setErrors({
        ...(stateField ? { stateCode: translateApiFieldError(e, [stateField]) } : {}),
        ...(typeField ? { partyType: translateApiFieldError(e, [typeField]) } : {}),
        ...(generalField ? { banner: translateApiFieldError(e, [generalField]) } : !stateField && !typeField ? { banner: translateApiError(e) } : {}),
      });
    },
  });

  if (!canEdit || !canCreate || party.linkedParty || party.linkedLedger || party.status !== 'active') return null;

  return (
    <>
      <Button type="button" variant="secondary" onClick={() => { setErrors({}); setOpen(true); }}>
        {t('statement:parties.addToMasters.action')}
      </Button>
      <Dialog open={open} onOpenChange={(next) => !mutation.isPending && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('statement:parties.addToMasters.title', { name: party.name })}</DialogTitle>
            <DialogDescription>{t('statement:parties.addToMasters.description')}</DialogDescription>
          </DialogHeader>
          {errors.banner ? <Alert tone="danger" title={errors.banner} /> : null}
          <NewMastersPartyFields
            partyType={partyType}
            onPartyTypeChange={setTypeOverride}
            stateCode={stateCode}
            onStateCodeChange={setStateOverride}
            partyTypeError={errors.partyType}
            stateCodeError={errors.stateCode}
          />
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={mutation.isPending}>
              {t('common:actions.cancel')}
            </Button>
            <Button
              type="button"
              loading={mutation.isPending}
              onClick={() => {
                if (!stateCode) return setErrors({ stateCode: translateFieldToken(encodeFieldIssue({ code: 'SELECTION_REQUIRED' })) });
                setErrors({});
                mutation.mutate();
              }}
            >
              {t('statement:parties.addToMasters.action')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
