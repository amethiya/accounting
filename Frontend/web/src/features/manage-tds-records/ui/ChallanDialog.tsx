import type { TdsDepositView } from '@books/shared';

import { useSetTdsChallan } from '../../../entities/tds/index.js';
import { useTdsTranslation } from '../../../shared/i18n/index.js';
import { FormDialog, toast } from '../../../shared/ui/index.js';

/** The two numbers on the bank's receipt. The quarterly return cannot be prepared without them. */
export function ChallanDialog({ deposit, onClose }: { deposit: TdsDepositView; onClose: () => void }) {
  const { t } = useTdsTranslation();
  const save = useSetTdsChallan();
  return (
    <FormDialog
      onClose={onClose}
      title={t('tds:challan.title')}
      description={t('tds:challan.description')}
      submitLabel={t('tds:challan.save')}
      initialValues={{ bsrCode: deposit.bsrCode ?? '', challanSerial: deposit.challanSerial ?? '' }}
      onSubmit={async (_, { values }) => {
        await save.mutateAsync({ id: deposit.id, body: values });
        onClose();
        toast({ tone: 'success', title: t('tds:challan.done') });
      }}
      // Codes, not numbers: a leading zero must stay.
      fields={[
        {
          name: 'bsrCode',
          type: 'number',
          label: t('tds:pay.bsr'),
          required: t('tds:pay.error.bsr'),
          validation: { maxLength: 7, pattern: /^\d{7}$/, message: t('tds:pay.error.bsr') },
        },
        { name: 'challanSerial', type: 'number', label: t('tds:pay.serial'), required: t('tds:pay.error.serial'), validation: { maxLength: 5 } },
      ]}
    />
  );
}
