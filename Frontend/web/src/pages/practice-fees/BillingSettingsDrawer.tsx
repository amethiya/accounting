import { saveFirmFeeSettingsBody } from '@books/shared';
import type { FirmFeeSettingsView } from '@books/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { firmFeeKeys, getFirmFeeOptions, saveFirmFeeSettings } from '../../shared/api/firm-fees.js';
import { useFirmFeesTranslation } from '../../shared/i18n/index.js';
import { Alert, ApiErrorState, Combobox, Drawer, RecordForm, toast } from '../../shared/ui/index.js';

export interface BillingSettingsDrawerProps {
  firmId: string;
  settings: FirmFeeSettingsView | null;
  onClose: () => void;
}

/** Whose books the invoices go into, and which service they are for. The service carries the GST rate. */
export function BillingSettingsDrawer({ firmId, settings, onClose }: BillingSettingsDrawerProps) {
  const { t } = useFirmFeesTranslation();
  const queryClient = useQueryClient();
  const [companyId, setCompanyId] = useState<string | null>(settings?.company.id ?? null);
  const options = useQuery({
    queryKey: firmFeeKeys.options(firmId, companyId),
    queryFn: ({ signal }) => getFirmFeeOptions(firmId, companyId, signal),
    placeholderData: (previous) => previous && { ...previous, services: [] },
  });
  const pick = (list: { id: string; name: string }[] | undefined) => (list ?? []).map((o) => ({ value: o.id, label: o.name }));
  const noServices = companyId !== null && options.isSuccess && !options.isPlaceholderData && options.data.services.length === 0;

  return (
    <Drawer open onOpenChange={(open) => !open && onClose()} title={t('firmFees:settings.title')} description={t('firmFees:settings.description')}>
      {options.isError ? (
        <ApiErrorState error={options.error} onRetry={() => void options.refetch()} what={t('firmFees:settings.title')} />
      ) : (
        <RecordForm
          columns={1}
          schema={saveFirmFeeSettingsBody}
          initial={{ companyId: settings?.company.id ?? null, itemId: settings?.item.id ?? null, version: settings?.version ?? 0 }}
          derive={(patch) => ('companyId' in patch ? { ...patch, itemId: null } : patch)}
          onCancel={onClose}
          onSubmit={async (body) => {
            await saveFirmFeeSettings(firmId, body);
            void queryClient.invalidateQueries({ queryKey: firmFeeKeys.firm(firmId) });
            toast({ tone: 'success', title: t('firmFees:settings.saved') });
            onClose();
          }}
          fields={[
            {
              name: 'companyId',
              label: t('firmFees:settings.company'),
              hint: t('firmFees:settings.companyHint'),
              required: true,
              kind: 'custom',
              render: (value, onChange) => (
                <Combobox
                  options={pick(options.data?.companies)}
                  value={value as string | null}
                  loading={options.isPending}
                  onValueChange={(next) => {
                    setCompanyId(next);
                    onChange(next);
                  }}
                />
              ),
            },
            {
              name: 'itemId',
              label: t('firmFees:settings.service'),
              hint: t('firmFees:settings.serviceHint'),
              required: true,
              disabled: companyId === null,
              kind: 'custom',
              render: (value, onChange) => <Combobox options={pick(options.data?.services)} value={value as string | null} loading={options.isFetching} disabled={companyId === null} onValueChange={onChange} />,
            },
          ]}
        >
          {() => (noServices ? <Alert tone="warning" title={t('firmFees:settings.noServices')} description={t('firmFees:settings.noServicesHint')} /> : null)}
        </RecordForm>
      )}
    </Drawer>
  );
}
