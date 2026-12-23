import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { LeadForm } from './LeadForm.js';
import { createLead } from '../../shared/api/crm.js';
import { useModuleMutation } from '../../shared/hooks/useModuleData.js';
import { useLeadsTranslation } from '../../shared/i18n/index.js';
import { Button, Can, Drawer, toast } from '../../shared/ui/index.js';

/** The Add lead button with its drawer, on the board and the list. */
export function AddLead() {
  const { t } = useLeadsTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const create = useModuleMutation(createLead);
  return (
    <Can permission="crm.create">
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" className="h-4 w-4" />
        {t('leads:list.new')}
      </Button>
      <Drawer open={open} onOpenChange={setOpen} size="lg" title={t('leads:list.new')}>
        <LeadForm
          onCancel={() => setOpen(false)}
          onSubmit={async (body) => {
            const lead = await create.mutateAsync(body);
            toast({ tone: 'success', title: t('common:record.saved') });
            navigate(`/leads/list/${lead.id}`);
          }}
        />
      </Drawer>
    </Can>
  );
}
