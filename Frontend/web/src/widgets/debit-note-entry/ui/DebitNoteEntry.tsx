import type { PurchaseDocumentDetail, PurchaseIssue, PurchaseTaxLineResult } from '@books/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { askedFor, narrationProps, useEntryRules } from '../../../entities/company-settings/index.js';
import { useGodownOptions } from '../../../entities/godown/index.js';
import {
  PurchaseIssuesBanner,
  PurchaseTotalsPanel,
  billPath,
  computeLiveDebit,
  debitAdjustmentRowsFrom,
  debitClampToRemaining,
  debitOwnTakeBySource,
  debitRemainingOf,
  debitFreeLeft,
  debitReturnRowsFrom,
  newDebitAdjustmentRow,
  usePurchaseDefaults,
  usePurchaseDocument,
  useInvalidatePurchase,
  validateDebitNote,
} from '../../../entities/purchase-document/index.js';
import type { DebitAdjustmentRow, DebitReturnRow, DebitSentLine, FormErrors } from '../../../entities/purchase-document/index.js';
import { useFetchReviewStatus, useReviewerName } from '../../../entities/review-item/index.js';
import { LotPicker } from '../../../features/pick-lots/index.js';
import { SubmitForReviewDialog, useSubmissionRequired, useSubmitForReview } from '../../../features/submit-for-review/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { updateDebitNote } from '../../../shared/api/purchase.js';
import type { PurchaseWrite } from '../../../shared/api/purchase.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { enumLabel, stateName, translateApiError, useFieldErrorText, usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { stockQuantityText } from '../../../shared/lib/lineUnits.js';
import { formatMoney, formatQuantity } from '../../../shared/lib/money.js';
import { Alert, Button, Combobox, DecimalField, FormActions, Input, SectionCard, Select, Textarea, toast, SaveTip } from '../../../shared/ui/index.js';
import { withLeaveGuard } from '../../../shared/ui/leaveGuard.js';

export type DebitNoteEntryOutcome = 'edited' | 'submitted' | 'draft';

export interface DebitNoteEntryExtra {
  warnings?: PurchaseIssue[] | undefined;
  reviewer?: string | undefined;
  number?: string | null | undefined;
  submitError?: string | undefined;
}

export interface DebitNoteEntryProps {
  /** The debit note draft being edited (it always exists: creation starts from a posted bill, T-1405 #3). */
  doc: PurchaseDocumentDetail;
  /** `edit`: the author's form (Save, Save and submit). `reviewer`: the review screen's correction, Save only, against the client's company. */
  mode: 'edit' | 'reviewer';
  /** The client the note belongs to (reviewer mode only). Never typed in: it comes from the review item. */
  companyId?: string | undefined;
  /** False when the note already has a review item or direct posting is not allowed: Save only. Defaults to true. */
  directActionsAllowed?: boolean | undefined;
  onDone: (doc: PurchaseDocumentDetail, outcome: DebitNoteEntryOutcome, extra?: DebitNoteEntryExtra) => void;
  onCancel: () => void;
  onReload?: (() => void) | undefined;
}

const RETURN_COLUMNS = 'lg:grid-cols-[minmax(10rem,2fr)_5rem_5rem_5rem_7rem_minmax(6rem,1fr)_minmax(7rem,1fr)]';
const ADJ_COLUMNS = 'lg:grid-cols-[minmax(12rem,2.4fr)_8rem_minmax(8rem,1fr)_minmax(8rem,1fr)_2rem]';
const CELL = 'h-8 py-1 text-sm';

/**
 * The debit note form (T-1414 D2). Supplier, place of supply and the original bill show read-only (the debit note copies
 * them, and every line's ITC and reverse-charge flags, from the bill and locks them). Date, reason (required to submit
 * or post) and notes are editable. A return lists every bill line with Billed, Already returned, Remaining and a Return
 * quantity that cannot exceed Remaining (0 or empty removes the row); a value adjustment picks bill lines and a taxable
 * amount no larger than what is left to debit. Live figures come from the shared `computeCreditLine` and
 * `summarizePurchaseLines` and are display only: after a save the server's figures replace them.
 */
function DebitNoteEntryForm({ doc, mode, companyId, directActionsAllowed = true, onDone, onCancel, onReload }: DebitNoteEntryProps) {
  const reviewer = mode === 'reviewer';
  const rules = useEntryRules('debit_note', !reviewer);
  const { t } = usePurchaseTranslation();
  const fieldError = useFieldErrorText();
  const baseId = useId();
  const canEdit = usePermission('purchase.edit');
  const canCreate = usePermission('purchase.create');
  const kind = doc.kind ?? 'return';
  const isReturn = kind === 'return';
  const draftAllowed = reviewer ? true : canEdit;
  const submissionRequired = useSubmissionRequired('debit_note') === 'required';
  const submitAllowed = !reviewer && draftAllowed && directActionsAllowed && canCreate;

  const billQuery = usePurchaseDocument('purchase_bill', doc.originalBill?.id ?? null, companyId);
  const bill = billQuery.data;
  const defaults = usePurchaseDefaults(companyId).data;
  const multiGodown = defaults?.multiGodown === true && isReturn;
  const godowns = useGodownOptions(multiGodown, companyId);
  const godownOptions = useMemo(() => (godowns.data?.data ?? []).map((g) => ({ value: g.id, label: g.name })), [godowns.data]);
  const inherit = '__inherit__';

  const own = useMemo(() => debitOwnTakeBySource(doc), [doc]);
  const [date, setDate] = useState(doc.date);
  const [reason, setReason] = useState(doc.reason ?? '');
  const [notes, setNotes] = useState(doc.notes ?? '');
  const [returns, setReturns] = useState<Record<string, DebitReturnRow>>(() => debitReturnRowsFrom(doc));
  const [adjustments, setAdjustments] = useState<DebitAdjustmentRow[]>(() => {
    const rows = debitAdjustmentRowsFrom(doc);
    return rows.length > 0 ? rows : [newDebitAdjustmentRow()];
  });
  const [clamped, setClamped] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<FormErrors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const version = useRef(doc.version);
  const lastSent = useRef<DebitSentLine[]>([]);

  const invalidate = useInvalidatePurchase(companyId);
  const submitMutation = useSubmitForReview();
  const fetchStatus = useFetchReviewStatus();
  const reviewerName = useReviewerName();
  const [submitTarget, setSubmitTarget] = useState<{ saved: PurchaseWrite; reviewer: string } | null>(null);
  const dialogFinished = useRef(false);

  const billLines = useMemo(() => bill?.lines ?? [], [bill]);
  const returnLines = useMemo(() => billLines.filter((l) => l.lineKind === 'quantity' && l.quantity !== null), [billLines]);
  const draft = { kind, date, reason, notes, billLines: isReturn ? returnLines : billLines, own, returns, adjustments, multiGodown };
  const live = useMemo(
    () => computeLiveDebit({ kind, date, reason, notes, billLines: isReturn ? returnLines : billLines, own, returns, adjustments, multiGodown }, doc),
    [kind, date, reason, notes, isReturn, returnLines, billLines, own, returns, adjustments, multiGodown, doc],
  );

  const setReturn = (lineId: string, patch: Partial<DebitReturnRow>) =>
    setReturns((prev) => ({ ...prev, [lineId]: { qty: prev[lineId]?.qty ?? '', free: prev[lineId]?.free ?? '', godownId: prev[lineId]?.godownId ?? '', lots: prev[lineId]?.lots ?? [], ...patch } }));
  const setAdjustment = (key: string, patch: Partial<DebitAdjustmentRow>) => setAdjustments((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  function showServerError(error: unknown) {
    if (error instanceof ApiError) {
      if (error.status === 409 && (error.reason === 'PURCHASE_VERSION_CONFLICT' || error.reason === 'REVIEW_DOCUMENT_LOCKED')) setStale(true);
      // A line problem (`lineNo` counts the lines as sent) lands on that row.
      const lineNo = Number(error.params?.['lineNo']);
      const sent = Number.isInteger(lineNo) && lineNo >= 1 ? lastSent.current[lineNo - 1] : undefined;
      if (sent && error.reason === 'PURCHASE_DEBIT_NOTE_EXCEEDS_BILL') {
        const marker = sent.kind === 'return' ? `return.${sent.lineId}` : `adj.${sent.key}.amount`;
        setErrors((prev) => ({ ...prev, [marker]: 'EXCEEDS' }));
      }
    }
    setBanner(translateApiError(error));
  }

  async function save(forSubmit: boolean): Promise<PurchaseWrite | null> {
    setBanner(null);
    setStale(false);
    const built = validateDebitNote(draft, forSubmit);
    setErrors(built.errors);
    if (!built.body) {
      setBanner(t('purchase:entry.fixErrors'));
      return null;
    }
    lastSent.current = built.sent;
    setBusy(true);
    try {
      const saved = await updateDebitNote(doc.id, built.body, version.current, companyId);
      version.current = saved.document.version;
      void invalidate();
      return saved;
    } catch (error) {
      showServerError(error);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    if (!draftAllowed || busy) return;
    const saved = await save(false);
    if (saved) onDone(saved.document, 'edited', { warnings: saved.warnings });
  }

  async function saveAndSubmit() {
    if (!submitAllowed || busy) return;
    const saved = await save(true);
    if (!saved) return;
    try {
      const status = await fetchStatus('debit_note', saved.document.id);
      if (!status.capabilities.canSubmit) {
        onDone(saved.document, 'edited', { warnings: saved.warnings });
        return;
      }
      dialogFinished.current = false;
      setSubmitTarget({ saved, reviewer: reviewerName.ofStatus(status) });
    } catch (error) {
      onDone(saved.document, 'edited', { warnings: saved.warnings, submitError: translateApiError(error) });
    }
  }

  async function submitSaved(saved: PurchaseWrite, who: string) {
    dialogFinished.current = true;
    try {
      const response = await submitMutation.mutateAsync({ documentType: 'debit_note', documentId: saved.document.id, documentVersion: saved.document.version });
      const number = response.item.documentNumber ?? saved.document.number;
      toast({ tone: 'success', title: number ? t('purchase:toast.submittedNumbered', { number, reviewer: who }) : t('purchase:toast.submitted', { reviewer: who }) });
      onDone(saved.document, 'submitted', { reviewer: who, number });
    } catch (error) {
      onDone(saved.document, 'edited', { warnings: saved.warnings, submitError: translateApiError(error) });
    }
  }

  const disabled = busy || !draftAllowed;
  const names = { item: (id: string) => doc.lines.find((l) => l.item.id === id)?.item.name, godown: (id: string) => godownOptions.find((g) => g.value === id)?.label };
  const rowError = (key: string, remaining: string, money: boolean): string | null => {
    const e = errors[key];
    if (!e) return null;
    if (e === 'EXCEEDS') return t('purchase:debitNote.exceeds', { remaining: money ? formatMoney(remaining) : formatQuantity(remaining) });
    return fieldError(e) ?? null;
  };

  if (billQuery.error) return <Alert tone="danger" title={translateApiError(billQuery.error)} />;

  return (
    <>
      <div className="flex flex-col gap-6">
        {banner ? (
          <Alert
            tone="danger"
            title={banner}
            description={
              stale && onReload ? (
                <Button type="button" variant="outline" size="sm" onClick={onReload}>
                  {t('purchase:debitNote.reload')}
                </Button>
              ) : undefined
            }
          />
        ) : null}
        <PurchaseIssuesBanner blocking={doc.issues.blocking} warnings={doc.issues.warnings} names={names} context="debit_note" />

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
        <div className="flex min-w-0 flex-col gap-6">
        <SectionCard title={t('purchase:debitNote.section.bill')}>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <ReadOnly label={t('purchase:bill.field.supplier')}>{doc.supplierSnapshot.name}</ReadOnly>
          <ReadOnly label={t('purchase:bill.field.placeOfSupply')}>
            {stateName(t, doc.placeOfSupply)} ({doc.placeOfSupply})
          </ReadOnly>
          <ReadOnly label={t('purchase:debitNote.field.bill')}>
            {doc.originalBill ? (
              <Link to={billPath(doc.originalBill.id)} className="font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {doc.originalBill.number ?? t('purchase:list.draft')}
              </Link>
            ) : (
              '—'
            )}
            {doc.originalBill ? <span className="block text-xs text-text-muted">{formatDate(doc.originalBill.date)}</span> : null}
          </ReadOnly>
          <ReadOnly label={t('purchase:debitNote.field.kind')}>{enumLabel(t, 'debitNoteKind', kind)}</ReadOnly>
          <Field label={t('purchase:debitNote.field.date')} id={`${baseId}-date`} error={fieldError(errors['date'])}>
            <Input id={`${baseId}-date`} type="date" value={date} min={doc.originalBill?.date} disabled={disabled} onChange={(e) => setDate(e.target.value)} aria-invalid={Boolean(errors['date'])} />
          </Field>
          <div className="md:col-span-2">
            <Field label={t('purchase:debitNote.field.reason')} id={`${baseId}-reason`} error={fieldError(errors['reason'])}>
              <Input
                id={`${baseId}-reason`}
                value={reason}
                maxLength={500}
                disabled={disabled}
                autoComplete="off"
                placeholder={t('purchase:debitNote.reasonPlaceholder')}
                onChange={(e) => setReason(e.target.value)}
                aria-invalid={Boolean(errors['reason'])}
              />
            </Field>
          </div>
        </div>
        </SectionCard>

        <SectionCard title={t('purchase:debitNote.section.items')} className="overflow-hidden" bodyClassName="p-0">
        {!bill ? (
          <p className="p-4 text-sm text-text-muted" aria-busy="true">
            {t('purchase:debitNote.loadingBill')}
          </p>
        ) : isReturn ? (
          <div className="overflow-x-auto">
            <div role="table" aria-label={t('purchase:debitNote.grid.returnLabel')} className="flex flex-col lg:min-w-[52rem]">
              <div role="row" className={`hidden gap-2 rounded-t-md bg-header px-3 py-2 text-sm font-semibold text-header-foreground lg:grid ${RETURN_COLUMNS}`}>
                <span role="columnheader">{t('purchase:entry.grid.item')}</span>
                <span role="columnheader" className="text-right">
                  {t('purchase:debitNote.grid.billed')}
                </span>
                <span role="columnheader" className="text-right">
                  {t('purchase:debitNote.grid.returned')}
                </span>
                <span role="columnheader" className="text-right">
                  {t('purchase:debitNote.grid.remaining')}
                </span>
                <span role="columnheader" className="text-right">
                  {t('purchase:debitNote.grid.returnQty')}
                </span>
                <span role="columnheader">{multiGodown ? t('purchase:entry.grid.godown') : ''}</span>
                <span role="columnheader" className="text-right">
                  {t('purchase:entry.grid.amount')}
                </span>
              </div>
              {returnLines.map((line) => {
                const rem = debitRemainingOf(line, own.get(line.id));
                const row = returns[line.id] ?? { qty: '', free: '', godownId: '', lots: [] };
                const result = live?.lines.get(line.id);
                const err = rowError(`return.${line.id}`, rem.quantity ?? '0', false);
                return (
                  <div key={line.id} role="row" data-testid={`return-row-${line.lineNo}`} className={`grid grid-cols-2 gap-x-2 gap-y-1.5 border-b border-border px-3 py-2 lg:items-start ${RETURN_COLUMNS}`}>
                    <div role="cell" className="col-span-2 flex flex-col lg:col-span-1">
                      <span className="text-sm font-medium text-text">{line.item.name}</span>
                      <span className="text-xs text-text-subtle">{t('purchase:debitNote.grid.lineN', { n: line.lineNo })}</span>
                    </div>
                    <Cell label={t('purchase:debitNote.grid.billed')}>
                      <span className="text-sm tabular-nums">{formatQuantity(line.quantity ?? '0')}</span>
                    </Cell>
                    <Cell label={t('purchase:debitNote.grid.returned')}>
                      <span className="text-sm tabular-nums" data-testid={`returned-${line.lineNo}`}>
                        {formatQuantity(rem.otherQuantity)}
                      </span>
                    </Cell>
                    <Cell label={t('purchase:debitNote.grid.remaining')}>
                      <span className="text-sm font-medium tabular-nums" data-testid={`remaining-${line.lineNo}`}>
                        {formatQuantity(rem.quantity ?? '0')}
                      </span>
                    </Cell>
                    <div role="cell" className="flex flex-col gap-0.5">
                      <span className="text-xs text-text-muted lg:sr-only">{t('purchase:debitNote.grid.returnQty')}</span>
                      <DecimalField
                        id={`${baseId}-qty-${line.lineNo}`}
                        value={row.qty}
                        onChange={(v) => {
                          const cut = debitClampToRemaining(v, rem.quantity ?? '0', 4);
                          // Leaving the field re-sends the capped figure; the note stays until the figure changes.
                          setClamped((c) => ({ ...c, [line.id]: cut.clamped || (c[line.id] === true && Number(cut.value) === Number(row.qty)) }));
                          setErrors((e) => ({ ...e, [`return.${line.id}`]: '' }));
                          setReturn(line.id, { qty: cut.value });
                        }}
                        maxDp={4}
                        preview={() => null}
                        disabled={disabled}
                        className={CELL}
                        aria-label={t('purchase:debitNote.grid.returnQtyOf', { n: line.lineNo })}
                        aria-invalid={Boolean(err)}
                      />
                      <span className="text-right text-xs text-text-subtle">{line.item.unit}</span>
                      {clamped[line.id] ? (
                        <span className="text-xs text-warning" data-testid={`clamped-${line.lineNo}`}>
                          {t('purchase:debitNote.atMost', { remaining: formatQuantity(rem.quantity ?? '0') })}
                        </span>
                      ) : null}
                      {err ? (
                        <span className="text-xs text-danger" data-testid={`row-error-${line.lineNo}`}>
                          {err}
                        </span>
                      ) : null}
                      {Number(line.freeQuantity ?? '0') > 0 ? (
                        <label className="mt-1 flex flex-col gap-0.5 text-xs text-text-muted">
                          {t('common:lineUnits.freeReturned')}
                          <DecimalField
                            value={row.free}
                            onChange={(free) => setReturn(line.id, { free })}
                            maxDp={4}
                            preview={() => null}
                            disabled={disabled}
                            className={CELL}
                            aria-label={t('common:lineUnits.freeReturnedOf', { n: line.lineNo })}
                            aria-invalid={Boolean(errors[`free.${line.id}`])}
                          />
                          {t('common:lineUnits.freeLeft', { quantity: formatQuantity(debitFreeLeft(line, own.get(line.id))) })}
                          {errors[`free.${line.id}`] ? <span className="text-danger">{fieldError(errors[`free.${line.id}`])}</span> : null}
                        </label>
                      ) : null}
                      {line.item.itemType === 'goods' ? (
                        <LotPicker item={line.item} quantity={stockQuantityText({ quantity: row.qty, freeQuantity: row.free, unitFactor: line.unitFactor ?? '1' })} godownId={row.godownId || line.godown?.id} direction="out" value={row.lots} onChange={(lots) => setReturn(line.id, { lots })} disabled={disabled} companyId={companyId} />
                      ) : null}
                    </div>
                    <div role="cell" className="flex flex-col gap-0.5">
                      {multiGodown && line.item.itemType === 'goods' ? (
                        <>
                          <span className="text-xs text-text-muted lg:sr-only">{t('purchase:entry.grid.godown')}</span>
                          <Select
                            options={[{ value: inherit, label: t('purchase:debitNote.grid.godownDefault') }, ...godownOptions]}
                            value={row.godownId || inherit}
                            disabled={disabled}
                            onValueChange={(g) => setReturn(line.id, { godownId: g === inherit ? '' : g, lots: [] })}
                            aria-label={t('purchase:entry.grid.godownOf', { n: line.lineNo })}
                            className={CELL}
                          />
                        </>
                      ) : null}
                    </div>
                    <AmountCell result={result} testId={`debit-amount-${line.lineNo}`} />
                  </div>
                );
              })}
            </div>
            <p className="px-3 py-2 text-xs text-text-subtle">{t('purchase:debitNote.grid.returnHint')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div role="table" aria-label={t('purchase:debitNote.grid.adjustmentLabel')} className="flex flex-col lg:min-w-[52rem]">
              <div role="row" className={`hidden gap-2 rounded-t-md bg-header px-3 py-2 text-sm font-semibold text-header-foreground lg:grid ${ADJ_COLUMNS}`}>
                <span role="columnheader">{t('purchase:debitNote.grid.billLine')}</span>
                <span role="columnheader" className="text-right">
                  {t('purchase:debitNote.grid.leftToDebit')}
                </span>
                <span role="columnheader" className="text-right">
                  {t('purchase:debitNote.grid.adjustAmount')}
                </span>
                <span role="columnheader" className="text-right">
                  {t('purchase:entry.grid.amount')}
                </span>
                <span role="columnheader">
                  <span className="sr-only">{t('purchase:entry.grid.actions')}</span>
                </span>
              </div>
              {adjustments.map((row, i) => {
                const line = billLines.find((l) => l.id === row.lineId);
                const rem = line ? debitRemainingOf(line, own.get(line.id)) : null;
                const result = live?.lines.get(row.key);
                const err = rowError(`adj.${row.key}.amount`, rem?.taxable ?? '0', true);
                const lineErr = errors[`adj.${row.key}.line`] ? fieldError(errors[`adj.${row.key}.line`]) : null;
                const options = billLines.map((l) => ({
                  value: l.id,
                  label: `#${l.lineNo} ${l.item.name}`,
                  hint: t('purchase:debitNote.grid.leftHint', { amount: formatMoney(debitRemainingOf(l, own.get(l.id)).taxable) }),
                }));
                return (
                  <div key={row.key} role="row" data-testid={`adjust-row-${i}`} className={`grid grid-cols-2 gap-x-2 gap-y-1.5 border-b border-border px-3 py-2 lg:items-start ${ADJ_COLUMNS}`}>
                    <div role="cell" className="col-span-2 flex flex-col gap-0.5 lg:col-span-1">
                      <span className="text-xs text-text-muted lg:sr-only">{t('purchase:debitNote.grid.billLine')}</span>
                      <Combobox
                        id={`${baseId}-line-${i}`}
                        options={options}
                        value={row.lineId || null}
                        onValueChange={(v) => {
                          setErrors((e) => ({ ...e, [`adj.${row.key}.line`]: '' }));
                          setAdjustment(row.key, { lineId: v ?? '' });
                        }}
                        placeholder={t('purchase:debitNote.grid.pickLine')}
                        emptyText={t('purchase:debitNote.grid.noLines')}
                        inputClassName={CELL}
                        disabled={disabled}
                        aria-label={t('purchase:debitNote.grid.billLineOf', { n: i + 1 })}
                        aria-invalid={Boolean(lineErr)}
                      />
                      {lineErr ? <span className="text-xs text-danger">{lineErr}</span> : null}
                    </div>
                    <Cell label={t('purchase:debitNote.grid.leftToDebit')}>
                      <span className="text-sm tabular-nums" data-testid={`left-${i}`}>
                        {rem ? formatMoney(rem.taxable) : '—'}
                      </span>
                    </Cell>
                    <div role="cell" className="flex flex-col gap-0.5">
                      <span className="text-xs text-text-muted lg:sr-only">{t('purchase:debitNote.grid.adjustAmount')}</span>
                      <DecimalField
                        id={`${baseId}-amt-${i}`}
                        value={row.amount}
                        onChange={(v) => {
                          const cut = rem ? debitClampToRemaining(v, rem.taxable, 2) : { value: v, clamped: false };
                          setClamped((c) => ({ ...c, [row.key]: cut.clamped }));
                          setErrors((e) => ({ ...e, [`adj.${row.key}.amount`]: '' }));
                          setAdjustment(row.key, { amount: cut.value });
                        }}
                        maxDp={2}
                        preview={() => null}
                        disabled={disabled}
                        className={CELL}
                        aria-label={t('purchase:debitNote.grid.adjustAmountOf', { n: i + 1 })}
                        aria-invalid={Boolean(err)}
                      />
                      {clamped[row.key] && rem ? <span className="text-xs text-warning">{t('purchase:debitNote.atMost', { remaining: formatMoney(rem.taxable) })}</span> : null}
                      {err ? <span className="text-xs text-danger">{err}</span> : null}
                    </div>
                    <AmountCell result={result} testId={`adjust-amount-${i}`} />
                    <div role="cell" className="flex lg:h-8 lg:items-center">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0"
                        aria-label={t('purchase:debitNote.grid.removeLine', { n: i + 1 })}
                        disabled={disabled}
                        onClick={() => setAdjustments((prev) => (prev.length <= 1 ? [newDebitAdjustmentRow()] : prev.filter((r) => r.key !== row.key)))}
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="px-3 py-2">
              <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => setAdjustments((prev) => [...prev, newDebitAdjustmentRow()])}>
                <Plus aria-hidden="true" className="h-4 w-4" />
                {t('purchase:debitNote.grid.addLine')}
              </Button>
            </div>
          </div>
        )}
        </SectionCard>
        {errors['lines'] ? <p className="text-sm text-danger">{fieldError(errors['lines'])}</p> : null}

        <SectionCard title={t('purchase:debitNote.section.notes')}>
          <Field label={askedFor(t('purchase:entry.notes'), rules.narrationRequired)} id={`${baseId}-notes`}>
            <Textarea {...narrationProps(rules)} id={`${baseId}-notes`} value={notes} maxLength={2000} rows={3} disabled={disabled} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </SectionCard>
        <p className="text-xs text-text-subtle">{t('purchase:debitNote.liveHint')}</p>
        </div>

        <aside aria-label={t('purchase:totals.title')} className="xl:sticky xl:top-20">
          {live ? (
            <PurchaseTotalsPanel totals={live.totals} regime={doc.taxRegime} stateHalfLabel={doc.stateHalfLabel} breakup={[]} live wording="debit" />
          ) : doc.lines.length > 0 ? (
            <PurchaseTotalsPanel totals={doc.totals} regime={doc.taxRegime} stateHalfLabel={doc.stateHalfLabel} breakup={doc.breakup} wording="debit" />
          ) : (
            <div className="rounded-lg border border-border bg-surface p-5 text-sm text-text-muted shadow-card" data-testid="purchase-totals-empty">
              {t('purchase:debitNote.totals.empty')}
            </div>
          )}
        </aside>
        </div>

        <FormActions
          className="rounded-lg border"
          start={
            <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
              {t('common:actions.cancel')}
            </Button>
          }
          end={
            <>
              {draftAllowed ? (
                <SaveTip action="draft">
<Button type="button" variant={submitAllowed ? 'outline' : 'primary'} loading={busy} onClick={() => void saveDraft()}>
                  {reviewer ? t('purchase:entry.saveCorrection') : t('purchase:entry.saveDraft')}
                </Button>
</SaveTip>
              ) : null}
              {submitAllowed ? (
                <SaveTip action="submit">
<Button type="button" loading={busy} onClick={() => void saveAndSubmit()}>
                  {submissionRequired ? t('purchase:entry.submitForReview') : t('purchase:entry.saveAndSubmit')}
                </Button>
</SaveTip>
              ) : null}
            </>
          }
        />
      </div>

      {submitTarget ? (
        <SubmitForReviewDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              const target = submitTarget;
              setSubmitTarget(null);
              if (!dialogFinished.current) onDone(target.saved.document, 'edited', { warnings: target.saved.warnings });
            }
          }}
          reviewer={submitTarget.reviewer}
          onConfirm={() => submitSaved(submitTarget.saved, submitTarget.reviewer)}
        />
      ) : null}
    </>
  );
}

function Field({ label, error, id, children }: { label: string; error?: string | null | undefined; id: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-text">
        {label}
      </label>
      {children}
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </div>
  );
}

function ReadOnly({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium text-text">{label}</span>
      <span className="text-sm text-text">{children}</span>
    </div>
  );
}

function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="cell" className="flex flex-col gap-0.5 lg:items-end lg:pt-1.5">
      <span className="text-xs text-text-muted lg:sr-only">{label}</span>
      {children}
    </div>
  );
}

/** One row's live amounts: what is debited, its taxable value, the tax, and the input tax credit given back. */
function AmountCell({ result, testId }: { result: PurchaseTaxLineResult | undefined; testId: string }) {
  const { t } = usePurchaseTranslation();
  return (
    <div role="cell" className="flex flex-col items-end gap-0.5 text-right tabular-nums" data-testid={testId}>
      <span className="text-xs text-text-muted lg:sr-only">{t('purchase:entry.grid.amount')}</span>
      {result ? (
        <>
          <span className="text-sm font-medium text-text">{formatMoney(result.supplierLineTotal)}</span>
          <span className="text-xs text-text-muted">
            {t('purchase:entry.grid.taxable')} {formatMoney(result.taxableAmount)}
          </span>
          <span className="text-xs text-text-muted">
            {t('purchase:entry.grid.tax')} {formatMoney(result.lineTax)}
          </span>
          <span className="text-xs text-text-muted" data-testid={`${testId}-itc`}>
            {t('purchase:debitNote.grid.itcReversed')} {formatMoney(result.itcAmount)}
          </span>
        </>
      ) : (
        <span aria-hidden="true" className="flex h-8 items-center text-text-subtle">
          —
        </span>
      )}
    </div>
  );
}

export const DebitNoteEntry = withLeaveGuard(DebitNoteEntryForm);
