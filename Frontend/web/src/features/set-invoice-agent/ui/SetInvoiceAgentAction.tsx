import { setInvoiceAgentBody } from '@books/shared';
import type { SalesDocumentDetail } from '@books/shared';
import { useState } from 'react';

import { SalesAgentCombobox, useInvalidateSales, useSalesDefaults } from '../../../entities/sales-document/index.js';
import type { SalesAgentOption } from '../../../entities/sales-document/index.js';
import { setInvoiceAgent } from '../../../shared/api/salesAgents.js';
import { useSalesTranslation } from '../../../shared/i18n/index.js';
import { Button, Can, Drawer, Form, toast } from '../../../shared/ui/index.js';

interface AgentValues extends Record<string, unknown> {
  expectedVersion: number;
  agentId: SalesAgentOption | null;
  agentCommissionPercent: string;
}

/** "Set agent" on a posted invoice: who brought the sale can be added or changed later, because it touches no amount. */
export function SetInvoiceAgentAction({ doc, onChanged }: { doc: SalesDocumentDetail; onChanged: () => void }) {
  const { t } = useSalesTranslation();
  const enabled = useSalesDefaults().data?.features.salesAgents === true;
  const invalidate = useInvalidateSales();
  const [open, setOpen] = useState(false);
  if (!enabled || doc.status !== 'posted') return null;
  const title = t(doc.agent ? 'sales:agent.change' : 'sales:agent.set');
  return (
    <Can permission="sales.edit">
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {title}
      </Button>
      <Drawer open={open} onOpenChange={setOpen} title={title} description={t('sales:agent.setBody')}>
        <Form<AgentValues, ReturnType<typeof setInvoiceAgentBody.parse>>
          schema={setInvoiceAgentBody}
          initialValues={{ expectedVersion: doc.version, agentId: doc.agent, agentCommissionPercent: doc.agent?.commissionPercent ?? '' }}
          derive={(patch) => ('agentId' in patch ? { ...patch, agentCommissionPercent: patch.agentId?.commissionPercent ?? '' } : patch)}
          onCancel={() => setOpen(false)}
          onSubmit={async (body) => {
            await setInvoiceAgent(doc.id, body);
            void invalidate();
            toast({ tone: 'success', title: t('common:record.saved') });
            setOpen(false);
            onChanged();
          }}
          fields={[
            {
              name: 'agentId',
              label: t('sales:agent.field'),
              type: 'custom',
              wide: true,
              render: ({ value, onChange }) => <SalesAgentCombobox value={value as SalesAgentOption | null} onChange={onChange} />,
            },
            { name: 'agentCommissionPercent', label: t('sales:agent.commission'), type: 'text', validation: { maxLength: 8 }, hint: t('sales:agent.commissionHint'), show: (v) => v.agentId !== null },
          ]}
        />
      </Drawer>
    </Can>
  );
}
