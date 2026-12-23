import { useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { requestSupportAccess, searchCompanies } from '../../shared/api/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Drawer, Form, asTyped, toast } from '../../shared/ui/index.js';
import type { FormHandle } from '../../shared/ui/index.js';

/** Ask one company for permission to read its books (M46). Mount it to open it. */
export function RequestSupportAccessDrawer({ onClose }: { onClose: () => void }) {
  const { t } = useAppTranslation('support');
  const queryClient = useQueryClient();
  const form = useRef<FormHandle>(null);

  async function send({ companyId, reason }: { companyId: string; reason: string }) {
    const request = await requestSupportAccess({ companyId, reason: reason.trim() });
    void queryClient.invalidateQueries({ queryKey: ['support-access', 'list'] });
    toast({ tone: 'success', title: t('sent', { company: request.company.name }) });
    onClose();
  }

  return (
    <Drawer open onOpenChange={() => form.current?.cancel()} title={t('askTitle')} description={t('askDescription')}>
      <Form
        handle={form}
        actions="bar"
        columns={1}
        submitLabel={t('send')}
        initialValues={{ companyId: '', reason: '' }}
        toBody={asTyped}
        onSubmit={send}
        onCancel={onClose}
        fields={[
          {
            name: 'companyId',
            type: 'combobox',
            label: t('company'),
            required: t('companyRequired'),
            placeholder: t('companyPlaceholder'),
            emptyText: t('noCompany'),
            searchOptions: async (search, _values, signal) => (await searchCompanies(search, signal)).map((c) => ({ value: c.id, label: c.name, hint: c.gstin ?? undefined })),
          },
          { name: 'reason', type: 'textarea', label: t('reason'), hint: t('reasonHint'), required: t('reasonRequired'), rows: 4, validation: { maxLength: 500 } },
        ]}
      />
    </Drawer>
  );
}
