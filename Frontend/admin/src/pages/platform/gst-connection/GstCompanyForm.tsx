import { GST_CONNECT_PROVIDERS } from '@books/shared';
import type { GstConnectProvider, GstConnectSettingsBody, GstConnectView } from '@books/shared';
import { useQueryClient } from '@tanstack/react-query';

import { GST_CONNECTION_KEY } from './keys.js';
import { saveGstConnection } from '../../../shared/api/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { Alert, Card, Form, toast } from '../../../shared/ui/index.js';

/** The GST company and its address. A changed account needs its own key, so everything starts again. */
export function GstCompanyForm({ settings }: { settings: GstConnectView }) {
  const { t } = useAppTranslation('gstConnection');
  const queryClient = useQueryClient();
  const canEdit = usePermission('settings.edit');
  const start = { provider: settings.provider as string, baseUrl: settings.baseUrl ?? '', isLive: settings.isLive };
  return (
    <Card className="p-4 pb-0 sm:px-6 sm:pt-6">
      <Form
        actions="bar"
        className="pb-4"
        readOnly={!canEdit}
        submitLabel={t('company.save')}
        initialValues={start}
        toBody={(v): GstConnectSettingsBody => {
          const real = v.provider !== 'sample';
          return { version: settings.version, provider: v.provider as GstConnectProvider, baseUrl: real ? v.baseUrl.trim().replace(/\/$/, '') : null, isLive: real && v.isLive };
        }}
        onSubmit={async (body: GstConnectSettingsBody) => {
          queryClient.setQueryData(GST_CONNECTION_KEY, await saveGstConnection(body));
          toast({ tone: 'success', title: t('company.saved') });
        }}
        sections={[
          {
            title: t('company.title'),
            description: t('company.description'),
            columns: 1,
            fields: [
              { name: 'provider', type: 'radioCards', label: t('company.label'), columns: 2, wide: true, options: GST_CONNECT_PROVIDERS.map((id) => ({ value: id, label: t(`provider.${id}.name`), description: t(`provider.${id}.text`) })) },
              {
                name: 'baseUrl',
                type: 'text',
                label: t('company.address'),
                hint: t('company.addressHint'),
                show: (v) => v.provider !== 'sample',
                required: (v) => v.provider !== 'sample',
                validation: { maxLength: 300, pattern: /^\s*https:\/\/[^\s/?#]+\/?\s*$/, message: t('company.addressWrong') },
              },
              { name: 'isLive', type: 'checkbox', label: t('company.isLive'), hint: t('company.isLiveHint'), show: (v) => v.provider !== 'sample' },
            ],
            content: ({ values }) =>
              (settings.on || settings.keyEnding) && (values.provider !== start.provider || values.baseUrl !== start.baseUrl || values.isLive !== start.isLive) ? <Alert tone="info" title={t('company.changed')} /> : null,
          },
        ]}
      />
    </Card>
  );
}
