import type { VoucherDetailView } from '@books/shared';
import { Lock } from 'lucide-react';
import { useState } from 'react';

import { PasswordDialog } from './PasswordDialog.js';
import { addAuditLock, getAuditLock } from '../../../shared/api/auditLock.js';
import { useInvalidateAccounting } from '../../../shared/hooks/useInvalidateAccounting.js';
import { useModuleMutation, useModuleQuery } from '../../../shared/hooks/useModuleData.js';
import { useAccountingTranslation } from '../../../shared/i18n/index.js';
import { Button, toast } from '../../../shared/ui/index.js';

/** "Lock as audited" on a posted voucher (T-6506). Offered only once the company has an audit password. */
export function AuditVoucherAction({ voucher, onLocked }: { voucher: VoucherDetailView; onLocked: () => void }) {
  const { t } = useAccountingTranslation();
  const [open, setOpen] = useState(false);
  const invalidate = useInvalidateAccounting();
  const offered = voucher.status === 'posted' && !voucher.audited;
  const settings = useModuleQuery(['accounting', 'audit-lock'], getAuditLock, offered);
  const add = useModuleMutation(addAuditLock);
  if (!offered || !settings.data?.password) return null;

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <Lock aria-hidden="true" className="h-4 w-4" />
        {t('accounting:auditLock.lockVoucher')}
      </Button>
      <PasswordDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('accounting:auditLock.lockVoucher')}
        description={t('accounting:auditLock.lockVoucherBody', { number: voucher.number ?? '' })}
        confirmLabel={t('accounting:auditLock.lockConfirm')}
        onSubmit={async (password) => {
          await add.mutateAsync({ kind: 'voucher', voucherId: voucher.id, note: null, password });
          void invalidate();
          toast({ tone: 'success', title: t('accounting:auditLock.locked') });
          onLocked();
        }}
      />
    </>
  );
}
