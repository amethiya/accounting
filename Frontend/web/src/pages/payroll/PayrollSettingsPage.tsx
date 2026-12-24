import { payrollSettingsBody } from '@books/shared';
import type { PayrollRates } from '@books/shared';

import { getPayrollSettings, savePayrollSettings } from '../../shared/api/payroll.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { usePayrollTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatMoney } from '../../shared/lib/money.js';
import { ApiErrorState, DescriptionList, PlainTable, Form, SectionCard, Skeleton, col, toast } from '../../shared/ui/index.js';

/** `/payroll/settings`: which pay counts for PF and ESI, and the legal rates in use. */
export function PayrollSettingsPage() {
  const { t } = usePayrollTranslation();
  const canEdit = usePermission('payroll.approve');
  const query = useModuleQuery(['payroll', 'settings'], getPayrollSettings);
  const save = useModuleMutation(savePayrollSettings);
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('payroll:tab.settings')} />;
  const s = query.data;
  if (!s) return <Skeleton className="h-64 w-full" />;
  return (
    <div className="flex flex-col gap-4">
      <SectionCard title={t('payroll:settings.title')}>
        {canEdit ? (
          <Form
            key={s.version}
            schema={payrollSettingsBody}
            initialValues={{ wageRule: s.wageRule as string, pfNumber: s.pfNumber ?? '', esiNumber: s.esiNumber ?? '', version: s.version }}
            onSubmit={async (body) => {
              await save.mutateAsync(body);
              toast({ tone: 'success', title: t('common:record.saved') });
            }}
            fields={[
              {
                name: 'wageRule',
                label: t('payroll:settings.wageRule'),
                type: 'select',
                required: true,
                wide: true,
                hint: t('payroll:settings.ruleHint'),
                options: (['labour_code', 'basic_only'] as const).map((v) => ({ value: v, label: t(`payroll:settings.${v}`) })),
              },
              { name: 'pfNumber', label: t('payroll:settings.pfNumber'), type: 'text', validation: { maxLength: 40 } },
              { name: 'esiNumber', label: t('payroll:settings.esiNumber'), type: 'text', validation: { maxLength: 40 } },
            ]}
          />
        ) : (
          <DescriptionList
            items={[
              { label: t('payroll:settings.wageRule'), value: t(`payroll:settings.${s.wageRule}`) },
              { label: t('payroll:settings.pfNumber'), value: s.pfNumber ?? '—' },
              { label: t('payroll:settings.esiNumber'), value: s.esiNumber ?? '—' },
            ]}
          />
        )}
      </SectionCard>
      <SectionCard title={t('payroll:settings.rates')} description={t('payroll:settings.ratesNote')}>
        <PlainTable<PayrollRates>
          tableId="payroll.rates"
          rows={s.rates}
          getRowId={(r) => r.effectiveFrom}
          emptyTitle=""
          columns={[
            col('from', t('payroll:settings.effectiveFrom'), (r) => formatDate(r.effectiveFrom), { kind: 'date', mobile: 'title' }),
            col('pfLimit', t('payroll:settings.pfLimit'), (r) => formatMoney(r.pfCeiling), { kind: 'money' }),
            col('pfRate', t('payroll:settings.pfRate'), (r) => `${r.pfEmployeeRate}% / ${r.pfEmployerRate}%`, { kind: 'number' }),
            col('esiLimit', t('payroll:settings.esiLimit'), (r) => formatMoney(r.esiCeiling), { kind: 'money' }),
            col('esiRate', t('payroll:settings.esiRate'), (r) => `${r.esiEmployeeRate}% / ${r.esiEmployerRate}%`, { kind: 'number' }),
          ]}
        />
      </SectionCard>
    </div>
  );
}
