import type { ExpenseReceiptStatus, ExpenseReceiptView } from '@books/shared';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import {
  ReceiptPreview,
  ReceiptStatusChip,
  isReceiptBusy,
  receiptFailureText,
  useReceipt,
} from '../../../entities/expense-receipt/index.js';
import { RemoveReceiptButton } from '../../../features/remove-expense-receipt/index.js';
import { RetryReceiptButton } from '../../../features/retry-expense-receipt/index.js';
import { UnlinkReceiptButton } from '../../../features/unlink-expense-receipt/index.js';
import { ReceiptDropZone } from '../../../features/upload-expense-receipt/index.js';
import { useExpensesTranslation } from '../../../shared/i18n/index.js';
import { formatDateTime } from '../../../shared/lib/dates.js';
import { useMediaQuery } from '../../../shared/ui/index.js';

/** The part of a receipt the panel needs; both the expense's receipt refs and a receipt view fit. */
export interface PanelReceipt {
  id: string;
  fileName: string;
  contentType: string;
  status: ExpenseReceiptStatus;
  uploadedBy: { id: string; name: string };
  createdAt: string;
}

export interface ExpenseReceiptPanelProps {
  receipts: readonly PanelReceipt[];
  /** Posted, cancelled or under review: show the receipts, offer nothing (T-1512 D5, AC 6). */
  readOnly?: boolean | undefined;
  /** The saved draft the receipts belong to: uploads attach to it on the server, and "Unlink" is offered. Absent on a new expense. */
  expenseId?: string | undefined;
  /** The client of a review screen (reviewer preview). Never typed in. */
  companyId?: string | undefined;
  /** Receipts the form may hold at most. */
  max?: number;
  onUploaded?: (receipt: ExpenseReceiptView) => void;
  /** After Unlink or Remove: the page drops it from its list. */
  onDetached?: (receiptId: string) => void;
  /** Each time a receipt's detail (with its suggestion) arrives as `extracted`: the form prefills from it. */
  onExtracted?: (receipt: ExpenseReceiptView) => void;
}

/**
 * The entry form's Receipt region and the expense view's receipts (T-1512 D5, D3): thumbnails/tabs for up to five receipts,
 * the selected one's status ("Reading...", the failure reason with Retry, "Still reading, keep typing"), uploader and time,
 * the preview (image with zoom and rotate, or a sandboxed PDF), and Unlink / Remove where the rules allow. On a phone the
 * preview is a collapsible panel above the lines; on a desktop it is a sticky right column. Polling stops on unmount.
 */
export function ExpenseReceiptPanel({ receipts, readOnly = false, expenseId, companyId, max = 5, onUploaded, onDetached, onExtracted }: ExpenseReceiptPanelProps) {
  const { t } = useExpensesTranslation();
  const wide = useMediaQuery('(min-width: 1024px)');
  const [selected, setSelected] = useState<string | null>(receipts[0]?.id ?? null);
  const [open, setOpen] = useState<boolean | null>(null);
  const expanded = open ?? wide;
  // Follow a newly added receipt, and fall back when the selected one is gone.
  useEffect(() => {
    if (receipts.length === 0) setSelected(null);
    else if (selected === null || !receipts.some((r) => r.id === selected)) setSelected(receipts[receipts.length - 1]?.id ?? null);
  }, [receipts, selected]);
  const current = receipts.find((r) => r.id === selected) ?? null;
  const canAdd = !readOnly && receipts.length < max;
  if (readOnly && receipts.length === 0) return null;

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 shadow-card lg:sticky lg:top-4 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto" data-testid="receipt-panel" aria-label={t('expenses:receipts.preview.title')}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setOpen(!expanded)}
        className="flex w-full items-center justify-between rounded-md text-md font-semibold text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:cursor-default"
      >
        <span>{t('expenses:receipts.preview.title')}{receipts.length > 1 ? ` (${receipts.length})` : ''}</span>
        <span className="lg:hidden" aria-hidden="true">
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </button>

      {receipts.length > 1 ? (
        <div role="tablist" aria-label={t('expenses:receipts.preview.title')} className="flex flex-wrap gap-1">
          {receipts.map((r, i) => (
            <button
              key={r.id}
              type="button"
              role="tab"
              aria-selected={r.id === selected}
              onClick={() => setSelected(r.id)}
              className={`max-w-[10rem] truncate rounded-md border px-2 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${r.id === selected ? 'border-primary bg-primary-subtle font-medium text-primary' : 'border-border text-text-muted'}`}
              title={r.fileName}
            >
              {i + 1}. {r.fileName}
            </button>
          ))}
        </div>
      ) : null}

      {receipts
        .filter((r) => r.id !== selected)
        .map((r) => (
          <ReceiptWatcher key={r.id} id={r.id} poll={!readOnly} companyId={companyId} onExtracted={onExtracted} />
        ))}

      {current ? (
        <SelectedReceipt
          key={current.id}
          receipt={current}
          readOnly={readOnly}
          linked={expenseId !== undefined}
          expanded={expanded}
          companyId={companyId}
          onExtracted={onExtracted}
          onDetached={onDetached}
        />
      ) : null}

      {canAdd ? <ReceiptDropZone {...(expenseId ? { expenseId } : {})} onUploaded={(r) => onUploaded?.(r)} /> : null}
    </section>
  );
}

function ReceiptWatcher({ id, poll, companyId, onExtracted }: { id: string; poll: boolean; companyId: string | undefined; onExtracted: ((r: ExpenseReceiptView) => void) | undefined }) {
  const query = useReceipt(id, { poll, companyId });
  useExtractedEffect(query.data, onExtracted);
  return null;
}

function useExtractedEffect(data: ExpenseReceiptView | undefined, onExtracted: ((r: ExpenseReceiptView) => void) | undefined) {
  const callback = useRef(onExtracted);
  callback.current = onExtracted;
  useEffect(() => {
    if (data && data.status === 'extracted') callback.current?.(data);
  }, [data]);
}

interface SelectedProps {
  receipt: PanelReceipt;
  readOnly: boolean;
  linked: boolean;
  expanded: boolean;
  companyId: string | undefined;
  onExtracted: ((r: ExpenseReceiptView) => void) | undefined;
  onDetached: ((id: string) => void) | undefined;
}

function SelectedReceipt({ receipt, readOnly, linked, expanded, companyId, onExtracted, onDetached }: SelectedProps) {
  const { t } = useExpensesTranslation();
  const query = useReceipt(receipt.id, { poll: !readOnly, companyId });
  useExtractedEffect(query.data, onExtracted);
  const live = query.data;
  const status = live?.status ?? receipt.status;
  const busy = isReceiptBusy(status);
  return (
    <div className="flex flex-col gap-2" data-testid="receipt-selected">
      <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
        <ReceiptStatusChip status={status} />
        <span className="min-w-0 truncate" title={receipt.fileName}>
          {receipt.fileName}
        </span>
      </div>
      <p className="text-xs text-text-muted">{t('expenses:receipts.preview.uploadedBy', { name: receipt.uploadedBy.name, time: formatDateTime(receipt.createdAt) })}</p>
      {busy && !readOnly ? (
        <p className="text-sm text-text-muted" role="status" data-testid="receipt-reading">
          {query.timedOut ? t('expenses:receipts.stillReading') : t('expenses:receipts.reading')}
        </p>
      ) : null}
      {status === 'failed' ? (
        <div className="flex flex-col items-start gap-2 rounded-md border border-border bg-danger-subtle p-3 text-sm" role="alert" data-testid="receipt-failed">
          <span className="text-danger">{receiptFailureText(t, live?.errorCode ?? null)}</span>
          <span className="text-xs text-text-muted">{t('expenses:receipts.typeByHand')}</span>
          {readOnly ? null : <RetryReceiptButton receiptId={receipt.id} />}
        </div>
      ) : null}
      {expanded ? <ReceiptPreview id={receipt.id} fileName={receipt.fileName} contentType={receipt.contentType} companyId={companyId} /> : null}
      {readOnly ? null : (
        <div className="flex flex-wrap items-center gap-1">
          {linked ? <UnlinkReceiptButton receiptId={receipt.id} onUnlinked={() => onDetached?.(receipt.id)} /> : null}
          <RemoveReceiptButton receiptId={receipt.id} fileName={receipt.fileName} uploadedById={receipt.uploadedBy.id} onRemoved={() => onDetached?.(receipt.id)} />
        </div>
      )}
    </div>
  );
}
