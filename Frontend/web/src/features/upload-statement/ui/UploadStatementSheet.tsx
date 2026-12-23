import type { BankAccountResponse } from '@books/shared';
import type { ReactNode, Ref } from 'react';
import { useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { FileDropZone } from './FileDropZone.js';
import { useMasterList } from '../../../entities/master/index.js';
import { MAX_UPLOAD_MB, isPdfFile } from '../../../entities/statement-upload/index.js';
import { uploadStatement } from '../../../shared/api/statement.js';
import { useInvalidateStatement } from '../../../shared/hooks/useInvalidateStatement.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useStatementTranslation } from '../../../shared/i18n/index.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import {
  Alert,
  Button,
  EmptyState,
  Form,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Skeleton,
  asTyped,
  toast,
} from '../../../shared/ui/index.js';
import type { FormHandle } from '../../../shared/ui/index.js';
import { uploadFormSchema } from '../model/schema.js';
import type { UploadFormValues } from '../model/schema.js';

function UploadForm({ accounts, onDone, handle }: { accounts: BankAccountResponse[]; onDone: () => void; handle: Ref<FormHandle> }) {
  const { t } = useStatementTranslation();
  const navigate = useNavigate();
  const invalidate = useInvalidateStatement();

  async function upload({ bankAccountId, file, password }: UploadFormValues) {
    if (file === null) return;
    // A password is a PDF-only field and is sent once, in the body; never in a URL or storage.
    const accepted = await uploadStatement({ bankAccountId, file, password: isPdfFile(file) && password ? password : undefined });
    void invalidate();
    toast({ tone: 'success', title: t('statement:upload.sheet.toast.uploaded') });
    onDone();
    void navigate(`/statement/uploads?panel=${accepted.upload.id}`);
  }

  return (
    <SheetBody>
      <Form
        handle={handle}
        actions="bar"
        columns={1}
        submitLabel={t('statement:upload.sheet.submit')}
        initialValues={{ bankAccountId: accounts.length === 1 ? (accounts[0]?.id ?? '') : '', file: null, password: '' } as UploadFormValues}
        // A password typed for a PDF does not belong to the spreadsheet picked after it.
        derive={(patch) => ('file' in patch && !isPdfFile(patch.file ?? null) ? { ...patch, password: '' } : patch)}
        schema={uploadFormSchema}
        toBody={asTyped}
        onSubmit={upload}
        onCancel={onDone}
        fields={[
          {
            name: 'bankAccountId',
            type: 'select',
            label: t('statement:upload.sheet.field.bankAccount.label'),
            required: true,
            placeholder: t('statement:upload.sheet.field.bankAccount.placeholder'),
            // "HDFC Current – ••1234": the account name with the last four digits of its number.
            options: accounts.map((a) => ({ value: a.id, label: t('statement:bankAccount.option', { name: a.name, last4: a.accountNumber.slice(-4) }) })),
          },
          {
            name: 'file',
            type: 'custom',
            label: t('statement:upload.sheet.field.file.label', { maxMb: MAX_UPLOAD_MB }),
            required: true,
            hint: ({ file }) => (file !== null && !isPdfFile(file) ? t('statement:upload.sheet.spreadsheetPassword') : undefined),
            render: ({ value, onChange }) => <FileDropZone file={value as File | null} onFileChange={onChange} />,
          },
          {
            name: 'password',
            type: 'password',
            label: t('statement:upload.sheet.field.password.label'),
            hint: t('statement:upload.sheet.field.password.hint'),
            autoComplete: 'off',
            show: ({ file }) => isPdfFile(file),
          },
        ]}
      />
    </SheetBody>
  );
}

export interface UploadStatementSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * "Upload statement" (T-0411 WP-B): bank account, file and — for a PDF only —
 * an optional password. On `202` it closes, toasts and opens the new upload's
 * panel on the Uploads page. The client checks extension and size as a
 * convenience; the server stays the authority.
 */
export function UploadStatementSheet({ open, onOpenChange }: UploadStatementSheetProps) {
  const { t } = useStatementTranslation();
  const canViewMasters = usePermission('masters.view');
  const form = useRef<FormHandle>(null);
  const close = () => onOpenChange(false);
  return (
    <Sheet open={open} onOpenChange={() => (form.current ? form.current.cancel() : close())}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>{t('statement:upload.sheet.title')}</SheetTitle>
          <SheetDescription>{t('statement:upload.sheet.description')}</SheetDescription>
        </SheetHeader>
        {canViewMasters ? (
          <BankAccountsGate onClose={close} form={form} />
        ) : (
          <NoBankAccounts
            title={t('statement:upload.sheet.noAccounts.title')}
            description={t('statement:upload.sheet.noAccounts.noAccess')}
            onClose={close}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function NoBankAccounts({
  title,
  description,
  onClose,
  action,
}: {
  title: string;
  description: string;
  onClose: () => void;
  action?: ReactNode;
}) {
  const { t } = useStatementTranslation();
  return (
    <>
      <SheetBody>
        <EmptyState title={title} description={description} {...withDefined('action', action)} />
      </SheetBody>
      <SheetFooter>
        <Button type="button" variant="secondary" onClick={onClose}>
          {t('common:actions.close')}
        </Button>
      </SheetFooter>
    </>
  );
}

function BankAccountsGate({ onClose, form }: { onClose: () => void; form: Ref<FormHandle> }) {
  const { t } = useStatementTranslation();
  const accounts = useMasterList('bank-accounts', { status: 'active', pageSize: 200 });

  if (accounts.isLoading) {
    return (
      <SheetBody>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </SheetBody>
    );
  }
  if (accounts.error) {
    return (
      <SheetBody>
        <Alert
          tone="danger"
          title={t('statement:upload.sheet.loadError.title')}
          description={t('statement:upload.sheet.loadError.description')}
        />
      </SheetBody>
    );
  }
  const list = accounts.data?.data ?? [];
  if (list.length === 0) {
    return (
      <NoBankAccounts
        title={t('statement:upload.sheet.noAccounts.title')}
        description={t('statement:upload.sheet.noAccounts.description')}
        onClose={onClose}
        action={
          <Button asChild variant="secondary">
            <Link to="/masters/bank-accounts" onClick={onClose}>
              {t('statement:upload.sheet.noAccounts.goTo')}
            </Link>
          </Button>
        }
      />
    );
  }
  return <UploadForm accounts={list} onDone={onClose} handle={form} />;
}
