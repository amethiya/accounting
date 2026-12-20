import type { StatementExportFormat, StatementSide } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';

import { useMasterList } from '../../../entities/master/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { exportAllStatementParties, exportStatementParty } from '../../../shared/api/statement-export.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { enumLabel, translateApiError, useStatementTranslation } from '../../../shared/i18n/index.js';
import { saveBlob } from '../../../shared/lib/download.js';
import { readExportFormat, writeExportFormat } from '../../../shared/lib/export-format-pref.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import {
  Alert,
  Button,
  Can,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  FormField,
  Input,
  SegmentedControl,
  Select,
  toast,
} from '../../../shared/ui/index.js';
import { EXPORT_FALLBACK_FILENAME } from '../model/filenames.js';

const ALL = 'all';

export type ExportScope =
  | { kind: 'party'; partyId: string }
  /** `linked` is the Parties page's current Linked filter (undefined = any). */
  | { kind: 'all'; linked?: boolean | undefined };

export interface ExportStatementLedgerProps {
  scope: ExportScope;
}

function useBankLabel() {
  const { t } = useStatementTranslation();
  return (account: { name: string; accountNumber: string }): string =>
    t('statement:bankAccount.option', { name: account.name, last4: account.accountNumber.slice(-4) });
}

/** The bank-account picker. Mounted only with `masters.view`; a load failure degrades to "All". */
function BankAccountField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useStatementTranslation();
  const bankLabel = useBankLabel();
  const accounts = useMasterList('bank-accounts', { status: 'active', pageSize: 200 });
  const options = [
    { value: ALL, label: t('statement:export.field.bankAccount.option.all') },
    ...(accounts.data?.data ?? []).map((a) => ({ value: a.id, label: bankLabel(a) })),
  ];
  return (
    <FormField label={t('statement:export.field.bankAccount.label')}>
      <Select options={options} value={value} onValueChange={onChange} disabled={accounts.isLoading} />
    </FormField>
  );
}

function ExportDialogBody({ scope, onClose }: { scope: ExportScope; onClose: () => void }) {
  const { t } = useStatementTranslation();
  const userId = useSessionStore((state) => state.user?.id ?? null);
  const canViewMasters = usePermission('masters.view');
  const [format, setFormat] = useState<StatementExportFormat>(() => readExportFormat(userId));
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [side, setSide] = useState<string>(ALL);
  const [bankAccountId, setBankAccountId] = useState(ALL);

  const formatOptions = [
    { value: 'xlsx', label: t('statement:export.field.format.option.xlsx') },
    { value: 'csv', label: t('statement:export.field.format.option.csv') },
  ];
  const sideOptions = [
    { value: ALL, label: t('statement:export.field.side.option.both') },
    { value: 'purchase', label: enumLabel(t, 'statementSide', 'purchase', 'long') },
    { value: 'sales', label: enumLabel(t, 'statementSide', 'sales', 'long') },
  ];

  const rangeInverted = dateFrom !== '' && dateTo !== '' && dateFrom > dateTo;

  const mutation = useMutation({
    mutationFn: () => {
      const filters = {
        format,
        ...(dateFrom ? { dateFrom } : {}),
        ...(dateTo ? { dateTo } : {}),
        ...(side !== ALL ? { side: side as StatementSide } : {}),
        ...(bankAccountId !== ALL ? { bankAccountId } : {}),
      };
      return scope.kind === 'party'
        ? exportStatementParty(scope.partyId, filters)
        : exportAllStatementParties({ ...filters, linked: scope.linked });
    },
    onSuccess: ({ blob, contentDisposition }) => {
      saveBlob(blob, contentDisposition, EXPORT_FALLBACK_FILENAME[format]);
      toast({ tone: 'success', title: t('statement:export.toast.success') });
      onClose();
    },
  });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (rangeInverted || mutation.isPending) return;
        mutation.mutate();
      }}
    >
      {mutation.error ? (
        <Alert
          tone="danger"
          title={t('statement:export.error.title')}
          description={mutation.error instanceof ApiError ? translateApiError(mutation.error) : t('statement:export.error.generic')}
        />
      ) : null}

      <FormField label={t('statement:export.field.format.label')}>
        <SegmentedControl
          aria-label={t('statement:export.field.format.label')}
          options={formatOptions}
          value={format}
          onValueChange={(next) => {
            const value = next as StatementExportFormat;
            setFormat(value);
            writeExportFormat(userId, value);
          }}
        />
      </FormField>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField label={t('statement:export.field.dateFrom.label')}>
          <Input type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} />
        </FormField>
        <FormField label={t('statement:export.field.dateTo.label')} {...(rangeInverted ? { error: t('validation:code.DATE_RANGE_INVALID') } : {})}>
          <Input type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} />
        </FormField>
      </div>

      <FormField label={t('statement:export.field.side.label')}>
        <Select options={sideOptions} value={side} onValueChange={setSide} />
      </FormField>

      {canViewMasters ? <BankAccountField value={bankAccountId} onChange={setBankAccountId} /> : null}

      {scope.kind === 'all' && scope.linked !== undefined ? (
        <p className="text-sm text-text-muted">
          {t('statement:export.note.linkedFilter', { context: scope.linked ? 'linked' : 'unlinked' })}
        </p>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onClose}>
          {t('common:actions.cancel')}
        </Button>
        <Button type="submit" disabled={rangeInverted || mutation.isPending}>
          <Download aria-hidden="true" className="h-4 w-4" />
          {mutation.isPending ? t('statement:export.action.downloading') : t('statement:export.action.download')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * The Export button and its dialog (T-0411 WP-E, T-0404 contract). Hidden
 * without `statement.export`; the server stays the authority. The file is
 * built server-side and only saved here: the UI never reads or sums it.
 */
export function ExportStatementLedger({ scope }: ExportStatementLedgerProps) {
  const { t } = useStatementTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Can permission="statement.export">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="secondary">
            <Download aria-hidden="true" className="h-4 w-4" />
            {t('statement:export.action.open')}
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('statement:export.dialog.title', { context: scope.kind })}</DialogTitle>
            <DialogDescription>{t('statement:export.dialog.description')}</DialogDescription>
          </DialogHeader>
          <ExportDialogBody scope={scope} onClose={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </Can>
  );
}
