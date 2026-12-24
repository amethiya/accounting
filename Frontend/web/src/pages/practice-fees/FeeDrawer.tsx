import { FIRM_FEE_FREQUENCIES, FIRM_FEE_NOTE_MAX, setFirmFeesBody } from '@books/shared';
import type { FirmFeeRow } from '@books/shared';
import { useQueryClient } from '@tanstack/react-query';

import { firmFeeKeys, setFirmFees } from '../../shared/api/firm-fees.js';
import { useFirmFeesTranslation } from '../../shared/i18n/index.js';
import { Drawer, Form, toast } from '../../shared/ui/index.js';

export interface FeeDrawerProps {
  firmId: string;
  /** One client, or several that all get the same fee. */
  rows: FirmFeeRow[];
  month: string;
  onClose: () => void;
}

/** Sets what one or many clients pay. */
export function FeeDrawer({ firmId, rows, month, onClose }: FeeDrawerProps) {
  const { t } = useFirmFeesTranslation();
  const queryClient = useQueryClient();
  const only = rows.length === 1 ? rows[0] : undefined;
  const replaced = rows.filter((r) => r.fee).length;

  return (
    <Drawer
      open
      onOpenChange={(open) => !open && onClose()}
      title={only ? only.company.name : t('firmFees:form.titleMany', { count: rows.length })}
      description={only || replaced === 0 ? t('firmFees:form.description') : t('firmFees:form.replaces', { count: replaced })}
    >
      <Form
        columns={1}
        schema={setFirmFeesBody}
        initialValues={{
          amount: only?.fee?.amount ?? '',
          frequency: (only?.fee?.frequency ?? 'monthly') as string,
          startMonth: only?.fee?.startMonth ?? month,
          endMonth: only?.fee?.endMonth ?? '',
          description: only?.fee?.description ?? '',
        }}
        toBody={(v) => ({
          ...v,
          endMonth: v.endMonth || null,
          description: v.description.trim() || null,
          clients: rows.map((r) => ({ companyId: r.company.id, version: r.fee?.version ?? 0 })),
        })}
        onCancel={onClose}
        onSubmit={async (body) => {
          try {
            await setFirmFees(firmId, body);
          } finally {
            // After a conflict the list must show the newer fee too.
            void queryClient.invalidateQueries({ queryKey: firmFeeKeys.firm(firmId) });
          }
          toast({ tone: 'success', title: t('firmFees:form.saved', { count: rows.length }) });
          onClose();
        }}
        fields={[
          { name: 'amount', label: t('firmFees:form.amount'), hint: t('firmFees:form.amountHint'), type: 'money', required: true },
          { name: 'frequency', label: t('firmFees:form.frequency'), type: 'select', required: true, options: FIRM_FEE_FREQUENCIES.map((value) => ({ value, label: t(`firmFees:frequency.${value}`) })) },
          { name: 'startMonth', label: t('firmFees:form.startMonth'), hint: t('firmFees:form.startMonthHint'), type: 'month', required: true },
          { name: 'endMonth', label: t('firmFees:form.endMonth'), hint: t('firmFees:form.endMonthHint'), type: 'month' },
          { name: 'description', label: t('firmFees:form.line'), hint: t('firmFees:form.lineHint'), type: 'text', validation: { maxLength: FIRM_FEE_NOTE_MAX } },
        ]}
      />
    </Drawer>
  );
}
