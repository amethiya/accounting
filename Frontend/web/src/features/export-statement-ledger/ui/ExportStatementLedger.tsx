import type { StatementExportFormat, StatementSide } from '@books/shared';
import { Download } from 'lucide-react';
import { useState } from 'react';

import { listMasters } from '../../../shared/api/masters.js';
import { exportAllStatementParties, exportStatementParty } from '../../../shared/api/statement-export.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { enumLabel, useStatementTranslation } from '../../../shared/i18n/index.js';
import { saveBlob } from '../../../shared/lib/download.js';
import { readExportFormat, writeExportFormat } from '../../../shared/lib/export-format-pref.js';
import { useSessionStore } from '../../../shared/model/session.store.js';
import {
  Button,
  Can,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Form,
  asTyped,
  toast,
} from '../../../shared/ui/index.js';
import { EXPORT_FALLBACK_FILENAME } from '../model/filenames.js';

export type ExportScope =
  | { kind: 'party'; partyId: string }
  /** `linked` is the Parties page's current Linked filter (undefined = any). */
  | { kind: 'all'; linked?: boolean | undefined };

export interface ExportStatementLedgerProps {
  scope: ExportScope;
}

interface Values {
  format: StatementExportFormat;
  dateFrom: string;
  dateTo: string;
  /** Blank: both sides. */
  side: string;
  /** Blank: every account. */
  bankAccountId: string;
}

function ExportDialogBody({ scope, onClose }: { scope: ExportScope; onClose: () => void }) {
  const { t } = useStatementTranslation();
  const userId = useSessionStore((state) => state.user?.id ?? null);
  const canViewMasters = usePermission('masters.view');

  async function loadBankAccounts() {
    const accounts = await listMasters('bank-accounts', { status: 'active', pageSize: 200 });
    return [
      { value: '', label: t('statement:export.field.bankAccount.option.all') },
      ...accounts.data.map((a) => ({ value: a.id, label: t('statement:bankAccount.option', { name: a.name, last4: a.accountNumber.slice(-4) }) })),
    ];
  }

  async function download({ format, dateFrom, dateTo, side, bankAccountId }: Values) {
    writeExportFormat(userId, format);
    const filters = {
      format,
      ...(dateFrom ? { dateFrom } : {}),
      ...(dateTo ? { dateTo } : {}),
      ...(side ? { side: side as StatementSide } : {}),
      ...(bankAccountId ? { bankAccountId } : {}),
    };
    const { blob, contentDisposition } =
      scope.kind === 'party' ? await exportStatementParty(scope.partyId, filters) : await exportAllStatementParties({ ...filters, linked: scope.linked });
    saveBlob(blob, contentDisposition, EXPORT_FALLBACK_FILENAME[format]);
    toast({ tone: 'success', title: t('statement:export.toast.success') });
    onClose();
  }

  return (
    <Form
      initialValues={{ format: readExportFormat(userId), dateFrom: '', dateTo: '', side: '', bankAccountId: '' } as Values}
      toBody={asTyped}
      onSubmit={download}
      fields={[
        {
          name: 'format',
          type: 'segmented',
          label: t('statement:export.field.format.label'),
          wide: true,
          options: [
            { value: 'xlsx', label: t('statement:export.field.format.option.xlsx') },
            { value: 'csv', label: t('statement:export.field.format.option.csv') },
          ],
        },
        { name: 'dateFrom', type: 'date', label: t('statement:export.field.dateFrom.label') },
        {
          name: 'dateTo',
          type: 'date',
          label: t('statement:export.field.dateTo.label'),
          validation: { custom: (to, { dateFrom }) => (to && dateFrom && dateFrom > (to as string) ? t('validation:code.DATE_RANGE_INVALID') : undefined) },
        },
        {
          name: 'side',
          type: 'select',
          label: t('statement:export.field.side.label'),
          wide: true,
          options: [
            { value: '', label: t('statement:export.field.side.option.both') },
            { value: 'purchase', label: enumLabel(t, 'statementSide', 'purchase', 'long') },
            { value: 'sales', label: enumLabel(t, 'statementSide', 'sales', 'long') },
          ],
        },
        {
          name: 'bankAccountId',
          type: 'select',
          label: t('statement:export.field.bankAccount.label'),
          wide: true,
          show: () => canViewMasters,
          loadOptions: loadBankAccounts,
        },
      ]}
      actions={({ busy }) => (
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="submit" loading={busy}>
            {busy ? t('statement:export.action.downloading') : t('statement:export.action.download')}
          </Button>
        </DialogFooter>
      )}
    >
      {() =>
        scope.kind === 'all' && scope.linked !== undefined ? (
          <p className="text-sm text-text-muted">{t('statement:export.note.linkedFilter', { context: scope.linked ? 'linked' : 'unlinked' })}</p>
        ) : null
      }
    </Form>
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
