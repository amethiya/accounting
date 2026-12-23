import { procurementSettingsBody } from '@books/shared';

import { getProcurementSettings, saveProcurementSettings } from '../../shared/api/procurement.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useProcurementTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, RecordForm, SectionCard, Skeleton, toast } from '../../shared/ui/index.js';

/** `/procurement/settings`. */
export function ProcurementSettingsPage() {
  const { t } = useProcurementTranslation();
  const query = useModuleQuery(['procurement', 'settings'], getProcurementSettings);
  const save = useModuleMutation(saveProcurementSettings);
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('procurement:tab.settings')} />;
  const s = query.data;
  if (!s) return <Skeleton className="h-64 w-full" />;
  return (
    <SectionCard title={t('procurement:settings.title')} description={t('procurement:settings.body')}>
      <RecordForm
        schema={procurementSettingsBody}
        initial={{ ...s, autoApproveBelow: s.autoApproveBelow ?? '' }}
        onSubmit={async (body) => {
          await save.mutateAsync(body);
          toast({ tone: 'success', title: t('common:record.saved') });
        }}
        fields={[
          { name: 'autoApproveBelow', label: t('procurement:settings.autoApproveBelow'), kind: 'money', hint: t('procurement:settings.autoHint') },
          { name: 'allowSelfApproval', label: t('procurement:settings.allowSelfApproval'), kind: 'checkbox' },
          { name: 'quantityTolerance', label: t('procurement:settings.quantityTolerance'), kind: 'rate', required: true },
          { name: 'rateTolerance', label: t('procurement:settings.rateTolerance'), kind: 'rate', required: true },
          { name: 'holdBills', label: t('procurement:settings.holdBills'), kind: 'checkbox', wide: true },
        ]}
      />
    </SectionCard>
  );
}
