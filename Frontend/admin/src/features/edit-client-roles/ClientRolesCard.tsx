import type { PartnerClientRoles } from '@books/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { getPartnerClientRoles, setPartnerClientRoles } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, CardSkeleton, Checkbox, SectionCard, toast } from '../../shared/ui/index.js';

const keyOf = (partnerId: string) => ['partners', 'client-roles', partnerId] as const;

/** M48: which built-in roles this partner's client companies may give their people. Clearing one stops new uses only. */
export function ClientRolesCard({ partnerId }: { partnerId: string }) {
  const { t } = useAppTranslation(['partners', 'common']);
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: keyOf(partnerId), queryFn: ({ signal }) => getPartnerClientRoles(partnerId, signal), retry: false });
  /** What the person changed; null shows what is saved. */
  const [draft, setDraft] = useState<ReadonlySet<string> | null>(null);
  const save = useMutation({
    mutationFn: (blocked: string[]) => setPartnerClientRoles(partnerId, blocked),
    onSuccess: (saved: PartnerClientRoles) => {
      queryClient.setQueryData(keyOf(partnerId), saved);
      setDraft(null);
      toast({ tone: 'success', title: t('partners:clientRoles.saved') });
    },
  });

  if (query.isPending) return <CardSkeleton className="h-40" />;
  const { roles, canEdit } = query.data ?? { roles: [], canEdit: false };
  const offered = draft ?? new Set(roles.filter((role) => role.offered).map((role) => role.id));

  function toggle(id: string, on: boolean) {
    const next = new Set(offered);
    if (on) next.add(id);
    else next.delete(id);
    setDraft(next);
  }

  return (
    <SectionCard title={t('partners:clientRoles.title')} description={t('partners:clientRoles.description')}>
      {query.isError ? (
        <Alert tone="danger" title={translateApiError(query.error)} />
      ) : (
        <div className="flex flex-col gap-4">
          {save.isError ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
          <ul className="flex flex-col divide-y divide-border">
            {roles.map((role) => (
              <li key={role.id} className="py-3 first:pt-0 last:pb-0">
                <Checkbox
                  checked={offered.has(role.id)}
                  disabled={!canEdit || role.alwaysOffered || save.isPending}
                  onChange={(e) => toggle(role.id, e.target.checked)}
                  label={role.name}
                  hint={role.alwaysOffered ? t('partners:clientRoles.always') : role.description}
                />
              </li>
            ))}
          </ul>
          {canEdit ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={draft === null} loading={save.isPending} onClick={() => save.mutate(roles.filter((role) => !offered.has(role.id)).map((role) => role.id))}>
                {t('partners:clientRoles.save')}
              </Button>
              {draft === null ? null : (
                <Button type="button" size="sm" variant="secondary" disabled={save.isPending} onClick={() => setDraft(null)}>
                  {t('common:actions.cancel')}
                </Button>
              )}
            </div>
          ) : null}
        </div>
      )}
    </SectionCard>
  );
}
