import type { SupportAccess } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useCompanySupportAccess } from '../../entities/support-access/index.js';
import { answerSupportAccess } from '../../shared/api/support-access.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../shared/lib/dates.js';
import { Alert, Button, ConfirmDialog, SectionCard, Skeleton, StatusChip, toast } from '../../shared/ui/index.js';

/** Settings, Access (M46): say yes or no to platform support, end their access early, and see earlier requests. */
export function SupportAccessCard({ companyId }: { companyId: string }) {
  const { t } = useAppTranslation(['practice', 'common']);
  const queryClient = useQueryClient();
  const query = useCompanySupportAccess(companyId, 'all');
  const [approving, setApproving] = useState<SupportAccess | null>(null);
  const answer = useMutation({
    mutationFn: ({ row, action }: { row: SupportAccess; action: 'approve' | 'decline' | 'end' }) => answerSupportAccess(companyId, row.id, action),
    onSuccess: (_, { row, action }) => {
      const name = row.requestedBy.fullName;
      const title = action === 'approve' ? t('practice:support.approved', { name }) : action === 'decline' ? t('practice:support.declined', { name }) : t('practice:support.ended');
      toast({ tone: 'success', title });
    },
    onError: (error) => toast({ tone: 'danger', title: translateApiError(error) }),
    onSettled: () => {
      setApproving(null);
      void queryClient.invalidateQueries({ queryKey: ['access'] });
    },
  });

  const rows = query.data?.data ?? [];
  const canDecide = query.data?.canDecide ?? false;
  const open = rows.filter((row) => row.state === 'requested' || row.state === 'active');
  const earlier = rows.filter((row) => row.state !== 'requested' && row.state !== 'active');

  return (
    <SectionCard title={t('practice:support.title')} description={t('practice:support.description')} bodyClassName="flex flex-col gap-4">
      {query.isPending ? <Skeleton className="h-12 w-full" /> : null}
      {query.isError ? <Alert tone="danger" title={t('practice:support.loadError')} description={translateApiError(query.error)} /> : null}
      {query.data && rows.length === 0 ? <p className="text-sm text-text-muted">{t('practice:support.none')}</p> : null}
      {open.map((row) => {
        const name = row.requestedBy.fullName;
        const waiting = row.state === 'requested';
        return (
          <div key={row.id} className="flex flex-col gap-3 rounded-md border border-border p-4">
            <p className="font-medium text-text">
              {waiting ? t('practice:support.waiting', { name }) : t('practice:support.open', { name, time: row.expiresAt ? formatDateTime(row.expiresAt) : '' })}
            </p>
            <p className="whitespace-pre-line break-words text-sm text-text-muted">
              {t('practice:support.reason')}: {row.reason}
            </p>
            {canDecide ? (
              <div className="flex flex-wrap gap-2">
                {waiting ? (
                  <>
                    <Button type="button" size="sm" disabled={answer.isPending} onClick={() => setApproving(row)}>
                      {t('practice:support.approve')}
                    </Button>
                    <Button type="button" size="sm" variant="secondary" disabled={answer.isPending} onClick={() => answer.mutate({ row, action: 'decline' })}>
                      {t('practice:support.decline')}
                    </Button>
                  </>
                ) : (
                  <Button type="button" size="sm" variant="danger" disabled={answer.isPending} onClick={() => answer.mutate({ row, action: 'end' })}>
                    {t('practice:support.end')}
                  </Button>
                )}
              </div>
            ) : (
              <p className="text-sm text-text-muted">{t('practice:support.cannotDecide')}</p>
            )}
          </div>
        );
      })}
      {earlier.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h4 className="text-sm font-medium text-text">{t('practice:support.history')}</h4>
          <ul className="flex flex-col divide-y divide-border">
            {earlier.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0 text-text">
                  {row.requestedBy.fullName} <span className="text-text-muted">· {formatDate(row.requestedAt)}</span>
                </span>
                <StatusChip size="sm" tone="neutral">{t(`practice:support.state.${row.state}`)}</StatusChip>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <ConfirmDialog
        open={approving !== null}
        onOpenChange={(next) => !next && setApproving(null)}
        title={t('practice:support.approveTitle', { name: approving?.requestedBy.fullName ?? '' })}
        description={t('practice:support.approveBody')}
        confirmLabel={t('practice:support.approve')}
        cancelLabel={t('common:actions.cancel')}
        pending={answer.isPending}
        onConfirm={() => {
          if (approving) answer.mutate({ row: approving, action: 'approve' });
        }}
      />
    </SectionCard>
  );
}
