import { einvoiceSettingsBody } from '@books/shared';
import type { EinvoiceSetup } from '@books/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { saveEinvoiceSettings, switchGstConnection } from '../../shared/api/einvoices.js';
import { useModuleMutation } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useGstTranslation } from '../../shared/i18n/index.js';
import { formatDate, todayIso } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { Alert, Button, ConfirmDialog, Form, SectionCard, StatusChip, toast } from '../../shared/ui/index.js';

/** Whether this company makes e-invoices, and whether it gets its numbers without the government site. */
export function EinvoiceSetupPanel({ setup }: { setup: EinvoiceSetup }) {
  const { t } = useGstTranslation();
  const canEdit = usePermission('einvoice.edit');
  const save = useModuleMutation(saveEinvoiceSettings);
  const connect = useModuleMutation(switchGstConnection);
  const [asking, setAsking] = useState(false);
  const { connection, rules } = setup;
  const companyLink = (text: string) => (
    <Link className="underline" to="/settings/company">
      {text}
    </Link>
  );

  return (
    <div className="flex flex-col gap-6">
      {!setup.registered ? <Alert tone="warning" title={t('gst:einvoice.setup.noGstin')} description={companyLink(t('gst:einvoice.setup.openCompany'))} /> : null}
      {setup.registered && !setup.addressComplete ? <Alert tone="warning" title={t('gst:einvoice.problem.company_address')} description={companyLink(t('gst:einvoice.setup.openCompany'))} /> : null}
      <SectionCard title={t('gst:einvoice.setup.who')} description={t('gst:einvoice.setup.whoBody', { limit: formatMoney(rules.turnoverLimit) })}>
        {setup.aboveLimit && !setup.on ? <Alert tone="warning" title={t('gst:einvoice.setup.aboveLimit')} className="mb-4" /> : null}
        {canEdit ? (
          <Form
            key={`${setup.on}:${setup.fromDate}:${setup.timeLimit}`}
            columns={1}
            schema={einvoiceSettingsBody}
            initialValues={{ on: setup.on, fromDate: setup.fromDate ?? todayIso(), timeLimit: setup.timeLimit }}
            submitLabel={t('gst:eway.save')}
            onSubmit={async (body) => {
              await save.mutateAsync(body);
              toast({ tone: 'success', title: t('common:record.saved') });
            }}
            fields={[
              { name: 'on', label: t('gst:einvoice.setup.on'), type: 'checkbox' },
              { name: 'fromDate', label: t('gst:einvoice.setup.from'), type: 'date', required: true, show: (v) => v.on, hint: t('gst:einvoice.setup.fromHint') },
              { name: 'timeLimit', label: t('gst:einvoice.setup.timeLimit', { limit: formatMoney(rules.lateTurnover) }), type: 'checkbox', show: (v) => v.on, hint: t('gst:einvoice.setup.timeLimitHint', { count: rules.lateDays }) },
            ]}
          />
        ) : (
          <p className="text-sm">{setup.on ? t('gst:einvoice.setup.isOn', { date: formatDate(setup.fromDate!) }) : t('gst:einvoice.setup.isOff')}</p>
        )}
      </SectionCard>
      <SectionCard
        title={t('gst:connect.title')}
        description={t('gst:connect.body')}
        actions={<StatusChip tone={connection.on ? (connection.practice ? 'warning' : 'success') : 'neutral'}>{t(connection.on ? (connection.practice ? 'gst:connect.practice' : 'gst:connect.on') : 'gst:connect.off')}</StatusChip>}
      >
        <div className="flex flex-col items-start gap-3">
          {!connection.available ? <Alert tone="info" title={t('gst:connect.unavailable')} /> : connection.practice ? <Alert tone="warning" title={t('gst:connect.practiceNote')} /> : null}
          {canEdit && (connection.on || connection.available) ? (
            <Button variant={connection.on ? 'outline' : 'primary'} onClick={() => setAsking(true)}>
              {t(connection.on ? 'gst:connect.turnOff' : 'gst:connect.turnOn')}
            </Button>
          ) : null}
        </div>
      </SectionCard>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t(connection.on ? 'gst:connect.offTitle' : 'gst:connect.onTitle')}
        description={t(connection.on ? 'gst:connect.offBody' : connection.practice ? 'gst:connect.onPractice' : 'gst:connect.onBody')}
        confirmLabel={t(connection.on ? 'gst:connect.turnOff' : 'gst:connect.turnOn')}
        pending={connect.isPending}
        onConfirm={async () => {
          try {
            await connect.mutateAsync(!connection.on);
            toast({ tone: 'success', title: t('common:record.saved') });
          } catch (error) {
            toast({ tone: 'danger', title: translateApiError(error) });
            throw error;
          }
        }}
      />
    </div>
  );
}
