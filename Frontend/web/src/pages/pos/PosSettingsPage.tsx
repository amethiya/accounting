import { posSettingsBody } from '@books/shared';

import { CashBankSelect } from '../../entities/bank-account/index.js';
import { getPosSettings, savePosSettings } from '../../shared/api/pos.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePosTranslation } from '../../shared/i18n/index.js';
import { blankToNull } from '../../shared/lib/blank-to-null.js';
import { ApiErrorState, RecordForm, SectionCard, Skeleton, toast } from '../../shared/ui/index.js';

/** `/pos/settings`. */
export function PosSettingsPage() {
  const { t } = usePosTranslation();
  const query = useModuleQuery(['pos', 'settings'], getPosSettings);
  const save = useModuleMutation(savePosSettings);
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('pos:tab.settings')} />;
  const s = query.data;
  if (!s) return <Skeleton className="h-64 w-full" />;
  const account = (value: unknown, onChange: (next: unknown) => void, optional: boolean) => <CashBankSelect value={value as string} onChange={onChange} optional={optional} />;
  return (
    <SectionCard title={t('pos:settings.title')}>
      <RecordForm
        schema={posSettingsBody}
        initial={{ cashLedgerId: s.cashLedgerId ?? '', upiLedgerId: s.upiLedgerId ?? '', cardLedgerId: s.cardLedgerId ?? '', maxDiscountPercent: s.maxDiscountPercent ?? '', receiptNote: s.receiptNote ?? '' }}
        toBody={(v) => blankToNull(v)}
        onSubmit={async (body) => {
          await save.mutateAsync(body);
          toast({ tone: 'success', title: t('common:record.saved') });
        }}
        fields={[
          { name: 'cashLedgerId', label: t('pos:settings.cash'), kind: 'custom', required: true, render: (v, set) => account(v, set, false) },
          { name: 'upiLedgerId', label: t('pos:settings.upi'), kind: 'custom', hint: t('pos:settings.methodHint'), render: (v, set) => account(v, set, true) },
          { name: 'cardLedgerId', label: t('pos:settings.card'), kind: 'custom', hint: t('pos:settings.methodHint'), render: (v, set) => account(v, set, true) },
          { name: 'maxDiscountPercent', label: t('pos:settings.maxDiscount'), kind: 'rate', hint: t('pos:settings.maxHint') },
          { name: 'receiptNote', label: t('pos:settings.note'), kind: 'text', maxLength: 300, wide: true },
        ]}
      />
    </SectionCard>
  );
}
