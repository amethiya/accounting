import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';

import { requestSupportAccess, searchCompanies } from '../../shared/api/index.js';
import type { FoundCompany } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, Combobox, Drawer, FormField, Textarea, toast } from '../../shared/ui/index.js';

const REASON_MAX = 500;

/** Ask one company for permission to read its books (M46). Mount it to open it. */
export function RequestSupportAccessDrawer({ onClose }: { onClose: () => void }) {
  const { t } = useAppTranslation('support');
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [company, setCompany] = useState<FoundCompany | null>(null);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const q = useDeferredValue(search);
  const found = useQuery({ queryKey: ['support-access', 'companies', q], queryFn: ({ signal }) => searchCompanies(q, signal), retry: false });

  const reasonOk = reason.trim() !== '' && reason.trim().length <= REASON_MAX;
  const send = useMutation({
    mutationFn: (target: FoundCompany) => requestSupportAccess({ companyId: target.id, reason: reason.trim() }),
    onSuccess: (_, target) => {
      void queryClient.invalidateQueries({ queryKey: ['support-access', 'list'] });
      toast({ tone: 'success', title: t('sent', { company: target.name }) });
      onClose();
    },
  });

  // The chosen company stays listed while a new search is typed, so its name never vanishes from the field.
  const rows = found.data ?? [];
  const options = company && !rows.some((row) => row.id === company.id) ? [company, ...rows] : rows;

  return (
    <Drawer
      open
      onOpenChange={(open) => !open && !send.isPending && onClose()}
      title={t('askTitle')}
      description={t('askDescription')}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" disabled={send.isPending} onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button type="submit" form="support-access" loading={send.isPending}>
            {t('send')}
          </Button>
        </div>
      }
    >
      <form
        id="support-access"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (company && reasonOk) send.mutate(company);
        }}
      >
        {send.isError ? <Alert tone="danger" title={translateApiError(send.error)} /> : null}
        {found.isError ? <Alert tone="danger" title={translateApiError(found.error)} /> : null}
        <FormField label={t('company')} required {...(tried && !company ? { error: t('companyRequired') } : {})}>
          <Combobox
            options={options.map((row) => ({ value: row.id, label: row.name, ...(row.gstin ? { hint: row.gstin } : {}) }))}
            value={company?.id ?? null}
            onValueChange={(id) => setCompany(options.find((row) => row.id === id) ?? null)}
            onSearchChange={setSearch}
            loading={found.isFetching}
            placeholder={t('companyPlaceholder')}
            emptyText={t('noCompany')}
          />
        </FormField>
        <FormField label={t('reason')} hint={t('reasonHint')} required {...(tried && !reasonOk ? { error: t('reasonRequired') } : {})}>
          <Textarea rows={4} value={reason} onChange={(e) => setReason(e.target.value)} />
        </FormField>
      </form>
    </Drawer>
  );
}
