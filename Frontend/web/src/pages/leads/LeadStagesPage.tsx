import { leadStageBody } from '@books/shared';
import type { LeadStageBody, LeadStageView } from '@books/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { createLeadStage, listLeadStages, updateLeadStage } from '../../shared/api/crm.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useLeadsTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Button, Can, Drawer, PlainTable, Form, StatusChip, col, toast } from '../../shared/ui/index.js';

/** `/leads/stages`: the steps leads go through. Won and Lost always stay last. */
export function LeadStagesPage() {
  const { t } = useLeadsTranslation();
  const canEdit = usePermission('crm.approve');
  const [open, setOpen] = useState<LeadStageView | 'new' | null>(null);
  const query = useModuleQuery(['leads', 'stages'], listLeadStages);
  const save = useModuleMutation((body: LeadStageBody) => (open === null || open === 'new' ? createLeadStage(body) : updateLeadStage(open.id, { ...body, version: open.version })));
  const current = open === null || open === 'new' ? undefined : open;
  const stages = query.data?.data ?? [];
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('leads:tab.stages')} />;
  return (
    <div className="flex flex-col gap-4">
      <Can permission="crm.approve">
        <Button className="self-end" onClick={() => setOpen('new')}>
          <Plus aria-hidden="true" className="h-4 w-4" />
          {t('leads:stages.new')}
        </Button>
      </Can>
      <PlainTable<LeadStageView>
        tableId="leads.stages"
        rows={stages}
        loading={query.isLoading}
        emptyTitle=""
        {...(canEdit ? { onRowClick: setOpen } : {})}
        columns={[
          col('name', t('leads:stages.name'), (r) => <span className="font-medium">{r.name}</span>, { mobile: 'title' }),
          col('leads', t('leads:stages.leads'), (r) => String(r.leadCount), { kind: 'number' }),
          col('active', t('leads:field.status'), (r) => <StatusChip tone={r.active ? 'success' : 'neutral'}>{t(r.active ? 'leads:stages.active' : 'leads:stages.hidden')}</StatusChip>, { kind: 'status' }),
        ]}
      />
      <Drawer open={open !== null} onOpenChange={(o) => (o ? undefined : setOpen(null))} size="sm" title={t(current ? 'leads:stages.edit' : 'leads:stages.new')}>
        <Form
          columns={1}
          schema={leadStageBody}
          initialValues={{ name: current?.name ?? '', position: String(current?.position ?? stages.filter((s) => s.kind === 'open').length + 1), active: current?.active ?? true }}
          onCancel={() => setOpen(null)}
          onSubmit={async (body) => {
            await save.mutateAsync(body);
            toast({ tone: 'success', title: t('common:record.saved') });
            setOpen(null);
          }}
          fields={[
            { name: 'name', label: t('leads:stages.name'), type: 'text', required: true, validation: { maxLength: 60 } },
            { name: 'position', label: t('leads:stages.position'), type: 'number', required: true, validation: { maxLength: 2 } },
            { name: 'active', label: t('leads:stages.active'), type: 'checkbox', show: () => current?.kind === 'open' },
          ]}
        />
      </Drawer>
    </div>
  );
}
