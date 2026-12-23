import type { ExpenseReceiptView } from '@books/shared';
import { Camera, Paperclip, Upload } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';

import { DuplicateReceiptDialog } from './DuplicateReceiptDialog.js';
import { RECEIPT_ACCEPT } from '../../../entities/expense-receipt/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useExpensesTranslation } from '../../../shared/i18n/index.js';
import { Button, Spinner } from '../../../shared/ui/index.js';
import { useUploadReceipt } from '../model/useUploadReceipt.js';

export interface ReceiptPickerProps {
  /** Attach to this draft expense on the server (needs `expenses.edit` too). Omitted, the receipt waits unlinked. */
  expenseId?: string | undefined;
  onUploaded: (receipt: ExpenseReceiptView) => void;
  disabled?: boolean | undefined;
}

/** Problem, error and cancel line shared by the two pickers. */
function UploadStatus({ upload }: { upload: ReturnType<typeof useUploadReceipt> }) {
  const { t } = useExpensesTranslation();
  return (
    <>
      {upload.uploading ? (
        <p className="flex items-center gap-2 text-sm text-text-muted" role="status" data-testid="receipt-uploading">
          <Spinner size={16} />
          {t('expenses:receipts.uploading')}
          <button type="button" onClick={upload.cancel} className="text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {t('common:actions.cancel')}
          </button>
        </p>
      ) : null}
      {upload.problem ? (
        <p className="text-sm text-danger" role="alert" data-testid="receipt-problem">
          {t(`expenses:receipts.problem.${upload.problem}`)}
        </p>
      ) : null}
      {upload.error ? (
        <p className="text-sm text-danger" role="alert">
          {upload.error}
        </p>
      ) : null}
      <DuplicateReceiptDialog duplicate={upload.duplicate} onClose={upload.clearDuplicate} />
    </>
  );
}

/**
 * "Scan receipt" (T-1512 D1a): a hidden file input with `capture="environment"`, so a phone opens its camera and a desktop
 * its file picker. Hidden, not disabled, without `expenses.create` (fail closed).
 */
export function ScanReceiptButton({ onUploaded, variant = 'outline' }: { onUploaded: (receipt: ExpenseReceiptView) => void; variant?: 'outline' | 'primary' | 'secondary' }) {
  const { t } = useExpensesTranslation();
  const allowed = usePermission('expenses.create');
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadReceipt({ onUploaded });
  if (!allowed) return null;
  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void upload.upload(file);
  };
  return (
    <div className="flex flex-col items-start gap-1">
      <input ref={input} type="file" accept={RECEIPT_ACCEPT} capture="environment" className="sr-only" tabIndex={-1} aria-label={t('expenses:receipts.scan')} data-testid="scan-receipt-input" onChange={onChange} />
      <Button type="button" variant={variant} disabled={upload.uploading} onClick={() => input.current?.click()}>
        <Camera aria-hidden="true" className="h-4 w-4" />
        {t('expenses:receipts.scan')}
      </Button>
      <UploadStatus upload={upload} />
    </div>
  );
}

/**
 * Drop zone plus "Attach receipt" for the entry form's Receipt region (T-1512 D1b). No `capture`: on a phone the picker
 * offers the camera and the files. Renders nothing without `expenses.create` (and `expenses.edit` when `expenseId` is given).
 */
export function ReceiptDropZone({ expenseId, onUploaded, disabled }: ReceiptPickerProps) {
  const { t } = useExpensesTranslation();
  const canCreate = usePermission('expenses.create');
  const canEdit = usePermission('expenses.edit');
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const upload = useUploadReceipt({ expenseId, onUploaded });
  if (!canCreate || (expenseId !== undefined && !canEdit)) return null;
  const blocked = disabled || upload.uploading;
  const take = (file: File | undefined) => {
    if (file && !blocked) void upload.upload(file);
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setOver(false);
    take(e.dataTransfer.files[0]);
  };
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      className={`flex flex-col items-center gap-2 rounded-lg border-2 border-dashed p-5 text-center transition-colors ${over ? 'border-primary bg-primary-subtle' : 'border-border-strong bg-surface-muted'}`}
      data-testid="receipt-dropzone"
    >
      <input
        ref={input}
        id={id}
        type="file"
        accept={RECEIPT_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-label={t('expenses:receipts.attach')}
        data-testid="attach-receipt-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          take(file);
        }}
      />
      <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-subtle text-primary">
        <Upload className="h-5 w-5" />
      </span>
      <p className="text-sm font-medium text-text">{t('expenses:receipts.drop')}</p>
      <Button type="button" variant="outline" size="sm" disabled={blocked} onClick={() => input.current?.click()}>
        <Paperclip aria-hidden="true" className="h-4 w-4" />
        {t('expenses:receipts.attach')}
      </Button>
      <p className="text-xs text-text-muted">{t('expenses:receipts.limits')}</p>
      <UploadStatus upload={upload} />
    </div>
  );
}
