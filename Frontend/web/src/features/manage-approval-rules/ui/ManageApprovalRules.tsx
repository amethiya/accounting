import type { ApprovalRuleView, ReviewDocumentType } from '@books/shared';
import { ChevronRight, ListChecks, Plus } from 'lucide-react';
import { Fragment, useState } from 'react';

import { ApprovalRuleForm } from './ApprovalRuleForm.js';
import { enumLabel, translateApiError, useSettingsTranslation } from '../../../shared/i18n/index.js';
import type { SettingsT } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { ApiErrorState, Button, Card, ConfirmDialog, Drawer, EmptyState, Skeleton, StatusChip, toast } from '../../../shared/ui/index.js';
import { useApprovalRules, useDeleteApprovalRule } from '../model/useApprovalRules.js';

function bandText(t: SettingsT, rule: ApprovalRuleView): string {
  if (rule.maxAmount !== null) {
    return t('settings:approvals.band.range', { min: formatMoney(rule.minAmount), max: formatMoney(rule.maxAmount) });
  }
  return /^0(\.0+)?$/.test(rule.minAmount)
    ? t('settings:approvals.band.any')
    : t('settings:approvals.band.from', { min: formatMoney(rule.minAmount) });
}

/** M20: the company's approval rules as cards, each showing its chain of roles; add and edit open in a drawer. */
export function ManageApprovalRules({ canEdit }: { canEdit: boolean }) {
  const { t } = useSettingsTranslation();
  const query = useApprovalRules();
  const remove = useDeleteApprovalRule();
  const [editing, setEditing] = useState<ApprovalRuleView | 'new' | null>(null);
  const [deleting, setDeleting] = useState<ApprovalRuleView | null>(null);

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (query.isError) {
    return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('settings:approvals.what')} />;
  }
  const { rules, roleOptions, managingFirm } = query.data;

  async function confirmDelete(rule: ApprovalRuleView) {
    try {
      await remove.mutateAsync(rule.id);
      toast({ tone: 'success', title: t('settings:approvals.toast.deleted') });
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    } finally {
      setDeleting(null);
    }
  }

  const addButton = canEdit ? (
    <Button type="button" onClick={() => setEditing('new')} className="shrink-0">
      <Plus aria-hidden="true" className="h-4 w-4" />
      {t('settings:approvals.new')}
    </Button>
  ) : null;

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {rules.length === 0 ? (
        <Card>
          <EmptyState
            icon={ListChecks}
            title={t('settings:approvals.empty.title')}
            description={t('settings:approvals.empty.body')}
            action={addButton}
          />
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="max-w-xl text-sm text-text-muted">{t('settings:approvals.intro')}</p>
            {addButton}
          </div>
          <ul className="flex flex-col gap-3">
            {rules.map((rule) => (
              <li key={rule.id}>
                <Card className="flex flex-col gap-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-text">
                        <span className="break-words">{rule.name}</span>
                        {rule.isActive ? null : <StatusChip tone="neutral">{t('settings:approvals.inactive')}</StatusChip>}
                      </h2>
                      <p className="text-sm text-text-muted">
                        {rule.documentType ? enumLabel(t, 'reviewDocumentType', rule.documentType as ReviewDocumentType) : t('settings:approvals.allTypes')}
                        {' · '}
                        <span className="tabular-nums">{bandText(t, rule)}</span>
                        {' · '}
                        {t(`settings:approvals.route.${rule.route}`)}
                      </p>
                    </div>
                    {canEdit ? (
                      <div className="flex gap-2">
                        <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(rule)}>
                          {t('common:actions.edit')}
                          <span className="sr-only"> {rule.name}</span>
                        </Button>
                        <Button type="button" size="sm" variant="ghost" onClick={() => setDeleting(rule)}>
                          {t('settings:approvals.delete.action')}
                          <span className="sr-only"> {rule.name}</span>
                        </Button>
                      </div>
                    ) : null}
                  </div>
                  <ol className="flex flex-wrap items-center gap-2">
                    {rule.steps.map((step, index) => (
                      <Fragment key={step.level}>
                        {index > 0 ? <ChevronRight aria-hidden="true" className="h-4 w-4 text-text-subtle" /> : null}
                        <li className="flex items-center gap-2 rounded-md border border-border bg-surface-muted px-3 py-1.5 text-sm">
                          <span className="text-xs text-text-muted">{t('settings:approvals.level', { level: step.level })}</span>
                          <span className="font-medium text-text">{step.role.name}</span>
                        </li>
                      </Fragment>
                    ))}
                  </ol>
                  {rule.route === 'practice' && managingFirm === null ? (
                    <p className="text-sm text-warning">{t('settings:approvals.noFirm')}</p>
                  ) : null}
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}

      <Drawer
        size="sm"
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        title={editing === 'new' ? t('settings:approvals.form.create') : t('settings:approvals.form.edit')}
      >
        {editing !== null ? (
          <ApprovalRuleForm
            key={editing === 'new' ? 'new' : `${editing.id}:${editing.version}`}
            rule={editing === 'new' ? null : editing}
            roleOptions={roleOptions}
            hasFirm={managingFirm !== null}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Drawer>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={t('settings:approvals.delete.title', { name: deleting?.name ?? '' })}
        description={t('settings:approvals.delete.body')}
        confirmLabel={t('settings:approvals.delete.action')}
        tone="danger"
        onConfirm={async () => {
          if (deleting) await confirmDelete(deleting);
        }}
      />
    </div>
  );
}
