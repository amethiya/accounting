import { Link } from 'react-router-dom';

import { usePermission } from '../hooks/usePermission.js';
import { useAppTranslation } from '../i18n/index.js';

/** Opens the accounting entry a record made. Nothing is shown to someone who may not read entries. */
export function VoucherLink({ id }: { id: string | null | undefined }) {
  const { t } = useAppTranslation('common');
  const allowed = usePermission('accounting.view');
  if (!id || !allowed) return <>—</>;
  return (
    <Link to={`/accounting/vouchers/${id}`} className="text-primary hover:underline" onClick={(e) => e.stopPropagation()}>
      {t('record.viewVoucher')}
    </Link>
  );
}
