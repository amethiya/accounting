import type { BankAccountResponse } from '@books/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';

import { FileDropZone } from './FileDropZone.js';
import { useMasterList } from '../../../entities/master/index.js';
import { MAX_UPLOAD_MB, isPdfFile } from '../../../entities/statement-upload/index.js';
import { uploadStatement } from '../../../shared/api/statement.js';
import { useInvalidateStatement } from '../../../shared/hooks/useInvalidateStatement.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useFieldErrorText, useStatementTranslation } from '../../../shared/i18n/index.js';
import { applyApiError } from '../../../shared/lib/api-errors.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import {
  Alert,
  Button,
  EmptyState,
  FormField,
  Input,
  Select,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Skeleton,
  toast,
} from '../../../shared/ui/index.js';
import { uploadFormSchema } from '../model/schema.js';
import type { UploadFormValues } from '../model/schema.js';

const FORM_ID = 'upload-statement-form';

function UploadForm({ accounts, onDone }: { accounts: BankAccountResponse[]; onDone: () => void }) {
  const { t } = useStatementTranslation();
  /** "HDFC Current – ••1234": the account name with the last four digits of its number. */
  const bankAccountLabel = (account: BankAccountResponse): string =>
    t('statement:bankAccount.option', { name: account.name, last4: account.accountNumber.slice(-4) });
  const fieldError = useFieldErrorText();
  const navigate = useNavigate();
  const invalidate = useInvalidateStatement();
  const [banner, setBanner] = useState<string | null>(null);
  const mutation = useMutation({ mutationFn: uploadStatement });

  const {
    control,
    handleSubmit,
    setError,
    setValue,
    watch,
    formState: { errors },
  } = useForm<UploadFormValues>({
    resolver: zodResolver(uploadFormSchema),
    defaultValues: { bankAccountId: accounts.length === 1 ? (accounts[0]?.id ?? '') : '', file: null, password: '' },
  });
  const file = watch('file');
  const pdf = isPdfFile(file);
  const spreadsheet = file !== null && !pdf;

  async function onSubmit(values: UploadFormValues) {
    setBanner(null);
    if (values.file === null) return;
    try {
      const accepted = await mutation.mutateAsync({
        bankAccountId: values.bankAccountId,
        // A password is a PDF-only field and is sent once, in the body; never in a URL or storage.
        password: isPdfFile(values.file) && values.password ? values.password : undefined,
        file: values.file,
      });
      void invalidate();
      toast({ tone: 'success', title: t('statement:upload.sheet.toast.uploaded') });
      onDone();
      void navigate(`/statement/uploads?panel=${accepted.upload.id}`);
    } catch (error) {
      const result = applyApiError(error, setError, ['bankAccountId', 'file', 'password']);
      setBanner(result.notFound ? t('statement:upload.sheet.bankAccountGone') : result.banner);
    }
  }

  return (
    <>
      <SheetBody>
    <form
      id={FORM_ID}
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        void handleSubmit(onSubmit)(e);
      }}
    >
      <fieldset disabled={mutation.isPending} className="flex flex-col gap-5">
        {banner ? <Alert tone="danger" title={banner} /> : null}

        <FormField
          label={t('statement:upload.sheet.field.bankAccount.label')}
          required
          {...withDefined('error', fieldError(errors.bankAccountId?.message))}
        >
          <Controller
            name="bankAccountId"
            control={control}
            render={({ field }) => (
              <Select
                aria-label={t('statement:upload.sheet.field.bankAccount.label')}
                options={accounts.map((account) => ({ value: account.id, label: bankAccountLabel(account) }))}
                value={field.value}
                onValueChange={field.onChange}
                placeholder={t('statement:upload.sheet.field.bankAccount.placeholder')}
              />
            )}
          />
        </FormField>

        <FormField
          label={t('statement:upload.sheet.field.file.label', { maxMb: MAX_UPLOAD_MB })}
          required
          {...withDefined('error', fieldError(errors.file?.message))}
        >
          <Controller
            name="file"
            control={control}
            render={({ field }) => (
              <FileDropZone
                name={field.name}
                ref={field.ref}
                file={field.value}
                invalid={Boolean(errors.file)}
                onBlur={field.onBlur}
                onFileChange={(chosen) => {
                  field.onChange(chosen);
                  if (!isPdfFile(chosen)) setValue('password', '');
                }}
              />
            )}
          />
        </FormField>

        {pdf ? (
          <FormField
            label={t('statement:upload.sheet.field.password.label')}
            hint={t('statement:upload.sheet.field.password.hint')}
            {...withDefined('error', fieldError(errors.password?.message))}
          >
            <Controller
              name="password"
              control={control}
              render={({ field }) => <Input {...field} type="password" autoComplete="off" />}
            />
          </FormField>
        ) : null}
        {spreadsheet ? (
          <p className="text-sm text-text-muted">{t('statement:upload.sheet.spreadsheetPassword')}</p>
        ) : null}
      </fieldset>
    </form>
      </SheetBody>
      <SheetFooter>
        <Button type="button" variant="secondary" onClick={onDone} disabled={mutation.isPending}>
          {t('common:actions.cancel')}
        </Button>
        <Button type="submit" form={FORM_ID} loading={mutation.isPending}>
          {t('statement:upload.sheet.submit')}
        </Button>
      </SheetFooter>
    </>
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
  const close = () => onOpenChange(false);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>{t('statement:upload.sheet.title')}</SheetTitle>
          <SheetDescription>{t('statement:upload.sheet.description')}</SheetDescription>
        </SheetHeader>
        {canViewMasters ? (
          <BankAccountsGate onClose={close} />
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

function BankAccountsGate({ onClose }: { onClose: () => void }) {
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
  return <UploadForm accounts={list} onDone={onClose} />;
}
