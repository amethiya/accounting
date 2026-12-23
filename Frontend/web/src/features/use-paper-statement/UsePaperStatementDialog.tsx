import { useMutation, useQuery } from '@tanstack/react-query';

import { useInvalidatePapers } from '../../entities/customer-paper/index.js';
import type { PaperItem } from '../../entities/customer-paper/index.js';
import { putPaperToUse } from '../../shared/api/customerPortal.js';
import { listMasters } from '../../shared/api/masters.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Form, Skeleton, toast } from '../../shared/ui/index.js';

export interface UsePaperStatementDialogProps {
  /** Null keeps it closed. */
  paper: PaperItem | null;
  onClose: () => void;
  onUsed: (used: { as: 'statement'; id: string }) => void;
  onAddAccount: (paper: PaperItem) => void;
}

/** Reads a bank statement the customer sent into their books: the accountant only says which bank account it belongs to. */
export function UsePaperStatementDialog({ paper, onClose, ...rest }: UsePaperStatementDialogProps) {
  const { t } = useAppTranslation('portal');
  return (
    <Dialog open={paper !== null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('statement.title')}</DialogTitle>
          <DialogDescription>{t('statement.description', { name: paper?.fileName ?? '' })}</DialogDescription>
        </DialogHeader>
        {paper ? <Body key={paper.id} paper={paper} onClose={onClose} {...rest} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Body({ paper, onClose, onUsed, onAddAccount }: UsePaperStatementDialogProps & { paper: PaperItem }) {
  const { t } = useAppTranslation(['portal', 'common']);
  const invalidate = useInvalidatePapers();
  const companyId = paper.company.id;
  const accounts = useQuery({
    queryKey: ['customer-papers', 'company', companyId, 'bank-accounts'],
    queryFn: async () => (await listMasters('bank-accounts', { status: 'active', pageSize: 200 }, companyId)).data,
    staleTime: 0,
  });
  const read = useMutation({
    mutationFn: (input: { bankAccountId: string; password: string }) =>
      putPaperToUse(companyId, paper.id, { as: 'statement', bankAccountId: input.bankAccountId, ...(input.password ? { password: input.password } : {}) }),
    onSettled: () => void invalidate(),
  });

  if (accounts.isPending) return <Skeleton className="h-10 w-full" />;
  if (accounts.isError) return <Alert tone="danger" title={translateApiError(accounts.error)} />;
  if (accounts.data.length === 0) {
    return (
      <>
        <Alert tone="warning" title={t('portal:statement.noAccount')} />
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" onClick={() => onAddAccount(paper)}>
            {t('portal:statement.addAccount')}
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <Form
      columns={1}
      onCancel={onClose}
      submitLabel={t('portal:statement.submit')}
      // The only account there is needs no choosing.
      initialValues={{ bankAccountId: (accounts.data.length === 1 ? accounts.data[0]?.id : undefined) ?? '', password: '' }}
      onSubmit={async (_, { values }) => {
        const { used } = await read.mutateAsync(values);
        toast({ tone: 'success', title: t('portal:statement.done') });
        onClose();
        if (used) onUsed({ as: 'statement', id: used.id });
      }}
      fields={[
        {
          name: 'bankAccountId',
          type: 'select',
          label: t('portal:statement.account'),
          required: true,
          placeholder: t('portal:statement.accountPlaceholder'),
          options: accounts.data.map((a) => ({ value: a.id, label: t('portal:statement.accountOption', { name: a.name, last4: a.accountNumber.slice(-4) }) })),
        },
        {
          name: 'password',
          type: 'password',
          label: t('portal:statement.password'),
          hint: t('portal:statement.passwordHint'),
          autoComplete: 'off',
          show: () => paper.contentType === 'application/pdf',
          validation: { maxLength: 128 },
        },
      ]}
    />
  );
}
