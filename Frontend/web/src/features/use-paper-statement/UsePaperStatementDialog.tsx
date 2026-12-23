import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { useInvalidatePapers } from '../../entities/customer-paper/index.js';
import type { PaperItem } from '../../entities/customer-paper/index.js';
import { putPaperToUse } from '../../shared/api/customerPortal.js';
import { listMasters } from '../../shared/api/masters.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, Select, Skeleton, toast } from '../../shared/ui/index.js';

export interface UsePaperStatementDialogProps {
  /** Null keeps it closed. */
  paper: PaperItem | null;
  onClose: () => void;
  onUsed: (used: { as: 'statement'; id: string }) => void;
  onAddAccount: (paper: PaperItem) => void;
}

/** Reads a bank statement the customer sent into their books: the accountant only says which bank account it belongs to. */
export function UsePaperStatementDialog({ paper, onClose, onUsed, onAddAccount }: UsePaperStatementDialogProps) {
  const { t } = useAppTranslation(['portal', 'common']);
  const companyId = paper?.company.id ?? '';
  const [chosen, setChosen] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const invalidate = useInvalidatePapers();
  const accounts = useQuery({
    queryKey: ['customer-papers', 'company', companyId, 'bank-accounts'],
    queryFn: async () => (await listMasters('bank-accounts', { status: 'active', pageSize: 200 }, companyId)).data,
    enabled: paper !== null,
    staleTime: 0,
  });
  const read = useMutation({
    mutationFn: (input: { paper: PaperItem; bankAccountId: string }) =>
      putPaperToUse(input.paper.company.id, input.paper.id, { as: 'statement', bankAccountId: input.bankAccountId, ...(password ? { password } : {}) }),
  });
  const { reset } = read;
  const paperId = paper?.id;
  useEffect(() => {
    setChosen(null);
    setPassword('');
    reset();
  }, [paperId, reset]);

  const options = accounts.data ?? [];
  const only = options.length === 1 ? options[0]?.id : undefined;
  const bankAccountId = chosen ?? only ?? '';

  async function submit() {
    if (!paper || bankAccountId === '') return;
    try {
      const { used } = await read.mutateAsync({ paper, bankAccountId });
      toast({ tone: 'success', title: t('portal:statement.done') });
      onClose();
      if (used) onUsed({ as: 'statement', id: used.id });
    } catch {
      return; // Shown in the dialog.
    } finally {
      void invalidate();
    }
  }

  return (
    <Dialog open={paper !== null} onOpenChange={(next) => !next && !read.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('portal:statement.title')}</DialogTitle>
          <DialogDescription>{t('portal:statement.description', { name: paper?.fileName ?? '' })}</DialogDescription>
        </DialogHeader>
        {accounts.isPending ? (
          <Skeleton className="h-10 w-full" />
        ) : accounts.isError ? (
          <Alert tone="danger" title={translateApiError(accounts.error)} />
        ) : options.length === 0 ? (
          <Alert tone="warning" title={t('portal:statement.noAccount')} />
        ) : (
          <div className="flex flex-col gap-4">
            <FormField label={t('portal:statement.account')} required>
              <Select
                value={bankAccountId}
                onValueChange={setChosen}
                placeholder={t('portal:statement.accountPlaceholder')}
                options={options.map((a) => ({ value: a.id, label: t('portal:statement.accountOption', { name: a.name, last4: a.accountNumber.slice(-4) }) }))}
              />
            </FormField>
            {paper?.contentType === 'application/pdf' ? (
              <FormField label={t('portal:statement.password')} hint={t('portal:statement.passwordHint')}>
                <Input type="password" autoComplete="off" maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} />
              </FormField>
            ) : null}
            {read.isError ? <Alert tone="danger" title={translateApiError(read.error)} /> : null}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={read.isPending} onClick={onClose}>
            {t('common:actions.cancel')}
          </Button>
          {accounts.data && options.length === 0 && paper ? (
            <Button type="button" onClick={() => onAddAccount(paper)}>
              {t('portal:statement.addAccount')}
            </Button>
          ) : (
            <Button type="button" loading={read.isPending} disabled={bankAccountId === ''} onClick={() => void submit()}>
              {t('portal:statement.submit')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
