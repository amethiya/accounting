import { useQuery } from '@tanstack/react-query';
import { Image } from 'react-native';

import { paymentCode } from '../../shared/api/endpoints';
import { useT } from '../../shared/i18n';
import { formatMoney } from '../../shared/lib/money';
import { useWorkspaceKey } from '../../shared/session/useAccess';
import { Card, Notice, Txt } from '../../shared/ui';

/** The buyer scans this with any UPI app. The amount and the invoice number are already filled in. */
export function PaymentCode({ id }: { id: string }) {
  const { t } = useT();
  const key = useWorkspaceKey();
  const { data } = useQuery({ queryKey: [...key, 'document', 'invoice', id, 'paymentCode'], queryFn: ({ signal }) => paymentCode(id, signal) });
  if (!data) return null;
  if (!data.hasUpiId) return <Notice tone="info">{t('newBill.noUpiId')}</Notice>;
  if (!data.code) return null;
  return (
    <Card style={{ alignItems: 'center' }}>
      <Txt as="heading">{t('newBill.scan', { amount: formatMoney(data.amountDue) })}</Txt>
      <Image accessibilityLabel={t('newBill.codeLabel')} source={{ uri: data.code.image }} style={{ width: 240, height: 240 }} />
      <Txt as="small" color="textMuted">{data.code.upiId}</Txt>
      <Txt as="small" color="textMuted" style={{ textAlign: 'center' }}>{t('newBill.checkMoney')}</Txt>
    </Card>
  );
}
