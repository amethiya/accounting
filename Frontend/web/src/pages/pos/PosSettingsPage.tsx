import { posSettingsBody } from '@books/shared';

import { CashBankSelect } from '../../entities/bank-account/index.js';
import { getPosSettings, savePosSettings } from '../../shared/api/pos.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePosTranslation } from '../../shared/i18n/index.js';
import { blankToNull } from '../../shared/lib/blank-to-null.js';
import { ApiErrorState, Form, SectionCard, Skeleton, toast } from '../../shared/ui/index.js';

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
      <Form
        schema={posSettingsBody}
        initialValues={{ cashLedgerId: s.cashLedgerId ?? '', upiLedgerId: s.upiLedgerId ?? '', cardLedgerId: s.cardLedgerId ?? '', maxDiscountPercent: s.maxDiscountPercent ?? '', receiptNote: s.receiptNote ?? '' }}
        toBody={(v) => blankToNull(v)}
        onSubmit={async (body) => {
          await save.mutateAsync(body);
          toast({ tone: 'success', title: t('common:record.saved') });
        }}
        fields={[
          { name: 'cashLedgerId', label: t('pos:settings.cash'), type: 'custom', required: true, render: ({ value, onChange }) => account(value, onChange, false) },
          { name: 'upiLedgerId', label: t('pos:settings.upi'), type: 'custom', hint: t('pos:settings.methodHint'), render: ({ value, onChange }) => account(value, onChange, true) },
          { name: 'cardLedgerId', label: t('pos:settings.card'), type: 'custom', hint: t('pos:settings.methodHint'), render: ({ value, onChange }) => account(value, onChange, true) },
          { name: 'maxDiscountPercent', label: t('pos:settings.maxDiscount'), type: 'percent', hint: t('pos:settings.maxHint') },
          { name: 'receiptNote', label: t('pos:settings.note'), type: 'text', validation: { maxLength: 300 }, wide: true },
        ]}
      />
    </SectionCard>
  );
}
