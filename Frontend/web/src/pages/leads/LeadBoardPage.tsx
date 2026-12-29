import type { LeadView } from '@books/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { AddLead } from './AddLead.js';
import { getLeadBoard, moveLead } from '../../shared/api/crm.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useLeadsTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { ApiErrorState, Card, CardSkeleton, Select, StatusChip, toast } from '../../shared/ui/index.js';

/** `/leads/board`: open leads in one column per stage. A card moves by dragging it, or with its Move box. */
export function LeadBoardPage() {
  const { t } = useLeadsTranslation();
  const canMove = usePermission('crm.edit');
  const query = useModuleQuery(['leads', 'board'], getLeadBoard);
  const move = useModuleMutation(({ lead, stageId }: { lead: LeadView; stageId: string }) => moveLead(lead.id, { stageId, lostReason: null, version: lead.version }));
  const [dragging, setDragging] = useState<LeadView | null>(null);

  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('leads:what')} />;
  if (!query.data) return <CardSkeleton className="h-64" />;
  const { columns } = query.data;
  const send = async (lead: LeadView, stageId: string) => {
    if (lead.stage.id === stageId) return;
    try {
      await move.mutateAsync({ lead, stageId });
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="self-end">
        <AddLead />
      </div>
      <div className="flex gap-4 overflow-x-auto pb-2">
        {columns.map(({ stage, value, leads }) => (
          <section
            key={stage.id}
            aria-label={stage.name}
            className="flex w-72 shrink-0 flex-col gap-3 rounded-lg bg-surface-muted p-3"
            onDragOver={(e) => (dragging ? e.preventDefault() : undefined)}
            onDrop={() => {
              if (dragging) void send(dragging, stage.id);
              setDragging(null);
            }}
          >
            <header className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-text">
                {stage.name} <span className="font-normal text-text-muted">{stage.leadCount}</span>
              </h2>
              <span className="text-xs text-text-muted">{formatMoney(value)}</span>
            </header>
            {leads.length === 0 ? <p className="text-sm text-text-subtle">{t('leads:board.empty')}</p> : null}
            {leads.map((lead) => (
              <Card key={lead.id} className="flex flex-col gap-2 p-3" draggable={canMove} onDragStart={() => setDragging(lead)} onDragEnd={() => setDragging(null)}>
                <Link to={`/leads/list/${lead.id}`} className="font-medium text-text hover:underline">
                  {lead.name}
                </Link>
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-text-muted">
                  <span>{formatMoney(lead.expectedValue)}</span>
                  {lead.nextFollowUp ? <StatusChip tone={lead.nextFollowUp < todayIso() ? 'danger' : 'info'}>{formatDate(lead.nextFollowUp)}</StatusChip> : null}
                </div>
                {lead.owner ? <span className="text-xs text-text-subtle">{lead.owner.name}</span> : null}
                {canMove ? (
                  <Select
                    aria-label={t('leads:board.move', { name: lead.name })}
                    options={columns.map((c) => ({ value: c.stage.id, label: c.stage.name }))}
                    value={stage.id}
                    onValueChange={(next) => void send(lead, next)}
                  />
                ) : null}
              </Card>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
