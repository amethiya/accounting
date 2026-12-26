import type { SalesDocumentDetail, SalesDocumentLineView, SalesIssue } from '@books/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { askedFor, narrationProps, useEntryRules } from '../../../entities/company-settings/index.js';
import { useGodownOptions } from '../../../entities/godown/index.js';
import { useFetchReviewStatus, useReviewerName } from '../../../entities/review-item/index.js';
import {
  SalesIssuesBanner,
  SalesTotalsPanel,
  adjustmentRowsFrom,
  clampToRemaining,
  computeLiveCredit,
  invoicePath,
  newAdjustmentRow,
  ownTakeBySource,
  remainingOf,
  freeLeft,
  returnRowsFrom,
  useInvalidateSales,
  useInvoice,
  useSalesDefaults,
  validateCreditNote,
} from '../../../entities/sales-document/index.js';
import type { AdjustmentRow, FormErrors, ReturnRow, SentLine } from '../../../entities/sales-document/index.js';
import { LotPicker } from '../../../features/pick-lots/index.js';
import { SubmitForReviewDialog, useSubmitForReview } from '../../../features/submit-for-review/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { updateCreditNote } from '../../../shared/api/sales.js';
import type { SalesWrite } from '../../../shared/api/sales.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { enumLabel, stateName, translateApiError, useFieldErrorText, useSalesTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { stockQuantityText } from '../../../shared/lib/lineUnits.js';
import { formatMoney, formatQuantity, sumMoney } from '../../../shared/lib/money.js';
import { Alert, Button, Combobox, DecimalField, FormActions, Input, SectionCard, Select, Textarea, toast, SaveTip } from '../../../shared/ui/index.js';
import { withLeaveGuard } from '../../../shared/ui/leaveGuard.js';

export type CreditNoteEntryOutcome = 'edited' | 'submitted' | 'draft';

export interface CreditNoteEntryExtra {
  warnings?: SalesIssue[] | undefined;
  reviewer?: string | undefined;
  number?: string | null | undefined;
  submitError?: string | undefined;
}

export interface CreditNoteEntryProps {
  /** The credit note draft being edited (it always exists: creation starts from an invoice, T-1305 #3). */
  doc: SalesDocumentDetail;
  /** `edit`: the author's form (Save, Save and submit). `reviewer`: the review screen's correction, Save only, against the client's company. */
  mode: 'edit' | 'reviewer';
  /** The client the note belongs to (reviewer mode only). Never typed in: it comes from the review item. */
  companyId?: string | undefined;
  /** False when the note already has a review item or direct posting is not allowed: Save only. Defaults to true. */
  directActionsAllowed?: boolean | undefined;
  onDone: (doc: SalesDocumentDetail, outcome: CreditNoteEntryOutcome, extra?: CreditNoteEntryExtra) => void;
  onCancel: () => void;
  onReload?: (() => void) | undefined;
}

const RETURN_COLUMNS = 'lg:grid-cols-[minmax(10rem,2fr)_5.5rem_5.5rem_5.5rem_7.5rem_minmax(6rem,1fr)_minmax(7rem,1fr)]';
const ADJ_COLUMNS = 'lg:grid-cols-[minmax(12rem,2.4fr)_8rem_minmax(8rem,1fr)_minmax(8rem,1fr)_2rem]';
const CELL = 'h-8 py-1 text-sm';

/**
 * The credit note form (T-1313 D2): a thin wrapper around the sales line and totals parts. Customer, place of supply and
 * the original invoice show read-only (the credit note copies them from the invoice and locks them). Date, reason
 * (required to submit or post) and notes are editable. A return lists every invoice line with Invoiced, Already
 * returned, Remaining and a Return quantity that cannot exceed Remaining (0 or empty removes the row); a value
 * adjustment picks invoice lines and a taxable amount no larger than what is left to credit. Live figures come from the
 * shared `computeCreditLine` and are display only: after a save the server's figures replace them.
 */
function CreditNoteEntryForm({ doc, mode, companyId, directActionsAllowed = true, onDone, onCancel, onReload }: CreditNoteEntryProps) {
  const reviewer = mode === 'reviewer';
  const rules = useEntryRules('credit_note', !reviewer);
  const { t } = useSalesTranslation();
  const fieldError = useFieldErrorText();
  const baseId = useId();
  const canEdit = usePermission('sales.edit');
  const canCreate = usePermission('sales.create');
  const kind = doc.creditNoteKind ?? 'return';
  const isReturn = kind === 'return';
  const draftAllowed = reviewer ? true : canEdit;
  const submitAllowed = !reviewer && draftAllowed && directActionsAllowed && canCreate;

  const invoiceQuery = useInvoice(doc.originalInvoice?.id ?? null, companyId);
  const invoice = invoiceQuery.data;
  const defaults = useSalesDefaults(companyId).data;
  const multiGodown = defaults?.multiGodown === true && isReturn;
  const godowns = useGodownOptions(multiGodown, companyId);
  const godownOptions = useMemo(() => (godowns.data?.data ?? []).map((g) => ({ value: g.id, label: g.name })), [godowns.data]);
  const inherit = '__inherit__';

  const own = useMemo(() => ownTakeBySource(doc), [doc]);
  const [date, setDate] = useState(doc.date);
  const [reason, setReason] = useState(doc.reason ?? '');
  const [notes, setNotes] = useState(doc.notes ?? '');
  const [returns, setReturns] = useState<Record<string, ReturnRow>>(() => returnRowsFrom(doc));
  const [adjustments, setAdjustments] = useState<AdjustmentRow[]>(() => {
    const rows = adjustmentRowsFrom(doc);
    return rows.length > 0 ? rows : [newAdjustmentRow()];
  });
  const [clamped, setClamped] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<FormErrors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const version = useRef(doc.version);
  const lastSent = useRef<SentLine[]>([]);

  const invalidate = useInvalidateSales(companyId);
  const submitMutation = useSubmitForReview();
  const fetchStatus = useFetchReviewStatus();
  const reviewerName = useReviewerName();
  const [submitTarget, setSubmitTarget] = useState<{ saved: SalesWrite; reviewer: string } | null>(null);
  const dialogFinished = useRef(false);

  const invoiceLines = useMemo<readonly SalesDocumentLineView[]>(() => invoice?.lines ?? [], [invoice]);
  const returnLines = useMemo(() => invoiceLines.filter((l) => l.lineKind === 'quantity' && l.quantity !== null), [invoiceLines]);
  const draft = { kind, date, reason, notes, invoiceLines: isReturn ? returnLines : invoiceLines, own, returns, adjustments, multiGodown };
  const supplierState = doc.supplier.stateCode ?? defaults?.supplier.stateCode ?? null;
  const live = useMemo(
    () =>
      supplierState
        ? computeLiveCredit(
            { kind, date, reason, notes, invoiceLines: isReturn ? returnLines : invoiceLines, own, returns, adjustments, multiGodown },
            { supplierStateCode: supplierState, placeOfSupply: doc.placeOfSupply, pricesIncludeTax: doc.pricesIncludeTax, roundOff: defaults?.roundOff.enabled ?? true, regime: doc.taxRegime },
          )
        : null,
    [kind, date, reason, notes, isReturn, returnLines, invoiceLines, own, returns, adjustments, multiGodown, supplierState, doc.placeOfSupply, doc.pricesIncludeTax, doc.taxRegime, defaults?.roundOff.enabled],
  );

  const setReturn = (lineId: string, patch: Partial<ReturnRow>) =>
    setReturns((prev) => ({ ...prev, [lineId]: { qty: prev[lineId]?.qty ?? '', free: prev[lineId]?.free ?? '', godownId: prev[lineId]?.godownId ?? '', lots: prev[lineId]?.lots ?? [], ...patch } }));
  const setAdjustment = (key: string, patch: Partial<AdjustmentRow>) => setAdjustments((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  function showServerError(error: unknown) {
    if (error instanceof ApiError) {
      if (error.status === 409 && (error.reason === 'SALES_VERSION_CONFLICT' || error.reason === 'REVIEW_DOCUMENT_LOCKED')) setStale(true);
      // A line problem (`lineNo` counts the lines as sent) lands on that row.
      const lineNo = Number(error.params?.['lineNo']);
      const sent = Number.isInteger(lineNo) && lineNo >= 1 ? lastSent.current[lineNo - 1] : undefined;
      if (sent && error.reason === 'SALES_CREDIT_NOTE_EXCEEDS_INVOICE') {
        const marker = sent.kind === 'return' ? `return.${sent.lineId}` : `adj.${sent.key}.amount`;
        setErrors((prev) => ({ ...prev, [marker]: 'EXCEEDS' }));
      }
    }
    setBanner(translateApiError(error));
  }

  async function save(forSubmit: boolean): Promise<SalesWrite | null> {
    setBanner(null);
    setStale(false);
    const built = validateCreditNote(draft, forSubmit);
    setErrors(built.errors);
    if (!built.body) {
      setBanner(t('sales:entry.fixErrors'));
      return null;
    }
    lastSent.current = built.sent;
    setBusy(true);
    try {
      const saved = await updateCreditNote(doc.id, built.body, version.current, companyId);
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
      const status = await fetchStatus('credit_note', saved.document.id);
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

  async function submitSaved(saved: SalesWrite, who: string) {
    dialogFinished.current = true;
    try {
      const response = await submitMutation.mutateAsync({ documentType: 'credit_note', documentId: saved.document.id, documentVersion: saved.document.version });
      const number = response.item.documentNumber ?? saved.document.number;
      toast({ tone: 'success', title: number ? t('sales:toast.submittedNumbered', { number, reviewer: who }) : t('sales:toast.submitted', { reviewer: who }) });
      onDone(saved.document, 'submitted', { reviewer: who, number });
    } catch (error) {
      onDone(saved.document, 'edited', { warnings: saved.warnings, submitError: translateApiError(error) });
    }
  }

  const disabled = busy || !draftAllowed;
  const names = { item: (id: string) => doc.lines.find((l) => l.item.id === id)?.item.name, godown: (id: string) => godownOptions.find((g) => g.value === id)?.label };
  const half = doc.stateHalfLabel === 'UTGST' ? t('sales:totals.utgst') : t('sales:totals.sgst');
  const taxHeader = doc.taxRegime === 'inter' ? t('sales:totals.igst') : `${t('sales:totals.cgst')} + ${half}`;
  const taxOf = (r: { cgstAmount: string; sgstAmount: string; igstAmount: string; cessAmount: string }) => sumMoney([r.cgstAmount, r.sgstAmount, r.igstAmount, r.cessAmount]);
  const rowError = (key: string, remaining: string, money: boolean): string | null => {
    const e = errors[key];
    if (!e) return null;
    if (e === 'EXCEEDS') return t('sales:creditNote.exceeds', { remaining: money ? formatMoney(remaining) : formatQuantity(remaining) });
    return fieldError(e) ?? null;
  };

  if (invoiceQuery.error) return <Alert tone="danger" title={translateApiError(invoiceQuery.error)} />;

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
                  {t('sales:creditNote.reload')}
                </Button>
              ) : undefined
            }
          />
        ) : null}
        <SalesIssuesBanner docKind="credit_note" blocking={doc.issues.blocking} warnings={doc.issues.warnings} names={names} />

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
        <div className="flex min-w-0 flex-col gap-6">
        <SectionCard title={t('sales:entry.section.party')}>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <ReadOnly label={t('sales:invoice.field.customer')}>{doc.customerSnapshot.name}</ReadOnly>
          <ReadOnly label={t('sales:invoice.field.placeOfSupply')}>
            {stateName(t, doc.placeOfSupply)} ({doc.placeOfSupply})
          </ReadOnly>
          <ReadOnly label={t('sales:creditNote.field.invoice')}>
            {doc.originalInvoice ? (
              <Link to={invoicePath(doc.originalInvoice.id)} className="font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {doc.originalInvoice.number ?? t('sales:list.draft')}
              </Link>
            ) : (
              '—'
            )}
            {doc.originalInvoice ? <span className="block text-xs text-text-muted">{formatDate(doc.originalInvoice.date)}</span> : null}
          </ReadOnly>
          <ReadOnly label={t('sales:creditNote.field.kind')}>{enumLabel(t, 'creditNoteKind', kind)}</ReadOnly>
          <Field label={t('sales:creditNote.field.date')} id={`${baseId}-date`} error={fieldError(errors['date'])}>
            <Input id={`${baseId}-date`} type="date" value={date} min={doc.originalInvoice?.date} disabled={disabled} onChange={(e) => setDate(e.target.value)} aria-invalid={Boolean(errors['date'])} />
          </Field>
          <div className="md:col-span-2">
            <Field label={t('sales:creditNote.field.reason')} id={`${baseId}-reason`} error={fieldError(errors['reason'])}>
              <Input
                id={`${baseId}-reason`}
                value={reason}
                maxLength={500}
                disabled={disabled}
                autoComplete="off"
                placeholder={t('sales:creditNote.reasonPlaceholder')}
                onChange={(e) => setReason(e.target.value)}
                aria-invalid={Boolean(errors['reason'])}
              />
            </Field>
          </div>
          <div className="md:col-span-2 lg:col-span-4">
            <Field label={askedFor(t('sales:entry.notes'), rules.narrationRequired)} id={`${baseId}-notes`}>
              <Textarea {...narrationProps(rules)} id={`${baseId}-notes`} value={notes} maxLength={2000} rows={2} disabled={disabled} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </div>
        </div>
        </SectionCard>

        {!invoice ? (
          <p className="text-sm text-text-muted" aria-busy="true">
            {t('sales:creditNote.loadingInvoice')}
          </p>
        ) : isReturn ? (
          <SectionCard title={t('sales:entry.section.items')} className="overflow-hidden" bodyClassName="p-0">
            <div role="table" aria-label={t('sales:creditNote.grid.returnLabel')} className="flex flex-col">
              <div role="row" className={`hidden gap-2 rounded-t-md bg-header px-3 py-2 text-sm font-semibold text-header-foreground lg:grid ${RETURN_COLUMNS}`}>
                <span role="columnheader">{t('sales:entry.grid.item')}</span>
                <span role="columnheader" className="text-right">
                  {t('sales:creditNote.grid.invoiced')}
                </span>
                <span role="columnheader" className="text-right">
                  {t('sales:creditNote.grid.returned')}
                </span>
                <span role="columnheader" className="text-right">
                  {t('sales:creditNote.grid.remaining')}
                </span>
                <span role="columnheader" className="text-right">
                  {t('sales:creditNote.grid.returnQty')}
                </span>
                <span role="columnheader">{multiGodown ? t('sales:entry.grid.godown') : ''}</span>
                <span role="columnheader" className="text-right">
                  {t('sales:entry.grid.amount')}
                </span>
              </div>
              {returnLines.map((line) => {
                const rem = remainingOf(line, own.get(line.id));
                const row = returns[line.id] ?? { qty: '', free: '', godownId: '', lots: [] };
                const result = live?.lines.get(line.id);
                const err = rowError(`return.${line.id}`, rem.quantity ?? '0', false);
                const unit = line.item.unit;
                return (
                  <div key={line.id} role="row" data-testid={`return-row-${line.lineNo}`} className={`grid grid-cols-2 gap-x-2 gap-y-1.5 border-b border-border px-3 py-2 lg:items-start ${RETURN_COLUMNS}`}>
                    <div role="cell" className="col-span-2 flex flex-col lg:col-span-1">
                      <span className="text-sm font-medium text-text">{line.item.name}</span>
                      <span className="text-xs text-text-subtle">{t('sales:creditNote.grid.lineN', { n: line.lineNo })}</span>
                    </div>
                    <Cell label={t('sales:creditNote.grid.invoiced')}>
                      <span className="text-sm tabular-nums">{formatQuantity(line.quantity ?? '0')}</span>
                    </Cell>
                    <Cell label={t('sales:creditNote.grid.returned')}>
                      <span className="text-sm tabular-nums" data-testid={`returned-${line.lineNo}`}>
                        {formatQuantity(rem.otherQuantity)}
                      </span>
                    </Cell>
                    <Cell label={t('sales:creditNote.grid.remaining')}>
                      <span className="text-sm font-medium tabular-nums" data-testid={`remaining-${line.lineNo}`}>
                        {formatQuantity(rem.quantity ?? '0')}
                      </span>
                    </Cell>
                    <div role="cell" className="flex flex-col gap-0.5">
                      <span className="text-xs text-text-muted lg:sr-only">{t('sales:creditNote.grid.returnQty')}</span>
                      <DecimalField
                        id={`${baseId}-qty-${line.lineNo}`}
                        value={row.qty}
                        onChange={(v) => {
                          const cut = clampToRemaining(v, rem.quantity ?? '0', 4);
                          // Leaving the field re-sends the capped figure; the note stays until the figure changes.
                          setClamped((c) => ({ ...c, [line.id]: cut.clamped || (c[line.id] === true && Number(cut.value) === Number(row.qty)) }));
                          setErrors((e) => ({ ...e, [`return.${line.id}`]: '' }));
                          setReturn(line.id, { qty: cut.value });
                        }}
                        maxDp={4}
                        preview={() => null}
                        disabled={disabled}
                        className={CELL}
                        aria-label={t('sales:creditNote.grid.returnQtyOf', { n: line.lineNo })}
                        aria-invalid={Boolean(err)}
                      />
                      <span className="text-right text-xs text-text-subtle">{unit}</span>
                      {clamped[line.id] ? (
                        <span className="text-xs text-warning" data-testid={`clamped-${line.lineNo}`}>
                          {t('sales:creditNote.atMost', { remaining: formatQuantity(rem.quantity ?? '0') })}
                        </span>
                      ) : null}
                      {err ? <span className="text-xs text-danger">{err}</span> : null}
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
                          {t('common:lineUnits.freeLeft', { quantity: formatQuantity(freeLeft(line, own.get(line.id))) })}
                          {errors[`free.${line.id}`] ? <span className="text-danger">{fieldError(errors[`free.${line.id}`])}</span> : null}
                        </label>
                      ) : null}
                      {line.item.itemType === 'goods' ? (
                        <LotPicker item={line.item} quantity={stockQuantityText({ quantity: row.qty, freeQuantity: row.free, unitFactor: line.unitFactor ?? '1' })} godownId={row.godownId || line.godown?.id} direction="in" value={row.lots} onChange={(lots) => setReturn(line.id, { lots })} disabled={disabled} companyId={companyId} />
                      ) : null}
                    </div>
                    <div role="cell" className="flex flex-col gap-0.5">
                      {multiGodown && line.item.itemType === 'goods' ? (
                        <>
                          <span className="text-xs text-text-muted lg:sr-only">{t('sales:entry.grid.godown')}</span>
                          <Select
                            options={[{ value: inherit, label: t('sales:creditNote.grid.godownDefault') }, ...godownOptions]}
                            value={row.godownId || inherit}
                            disabled={disabled}
                            onValueChange={(g) => setReturn(line.id, { godownId: g === inherit ? '' : g, lots: [] })}
                            aria-label={t('sales:entry.grid.godownOf', { n: line.lineNo })}
                            className={CELL}
                          />
                        </>
                      ) : null}
                    </div>
                    <AmountCell result={result} taxOf={taxOf} label={t('sales:entry.grid.amount')} taxable={t('sales:entry.grid.taxable')} tax={t('sales:entry.grid.tax')} testId={`credit-amount-${line.lineNo}`} />
                  </div>
                );
              })}
            </div>
            <p className="px-3 py-2 text-xs text-text-subtle">{t('sales:creditNote.grid.returnHint')}</p>
          </SectionCard>
        ) : (
          <SectionCard title={t('sales:entry.section.items')} className="overflow-hidden" bodyClassName="p-0">
            <div role="table" aria-label={t('sales:creditNote.grid.adjustmentLabel')} className="flex flex-col">
              <div role="row" className={`hidden gap-2 rounded-t-md bg-header px-3 py-2 text-sm font-semibold text-header-foreground lg:grid ${ADJ_COLUMNS}`}>
                <span role="columnheader">{t('sales:creditNote.grid.invoiceLine')}</span>
                <span role="columnheader" className="text-right">
                  {t('sales:creditNote.grid.leftToCredit')}
                </span>
                <span role="columnheader" className="text-right">
                  {t('sales:creditNote.grid.adjustAmount')}
                </span>
                <span role="columnheader" className="text-right">
                  {t('sales:entry.grid.amount')}
                </span>
                <span role="columnheader">
                  <span className="sr-only">{t('sales:entry.grid.actions')}</span>
                </span>
              </div>
              {adjustments.map((row, i) => {
                const line = invoiceLines.find((l) => l.id === row.lineId);
                const rem = line ? remainingOf(line, own.get(line.id)) : null;
                const result = live?.lines.get(row.key);
                const err = rowError(`adj.${row.key}.amount`, rem?.taxable ?? '0', true);
                const lineErr = errors[`adj.${row.key}.line`] ? fieldError(errors[`adj.${row.key}.line`]) : null;
                const options = invoiceLines.map((l) => ({
                  value: l.id,
                  label: `#${l.lineNo} ${l.item.name}`,
                  hint: t('sales:creditNote.grid.leftHint', { amount: formatMoney(remainingOf(l, own.get(l.id)).taxable) }),
                }));
                return (
                  <div key={row.key} role="row" data-testid={`adjust-row-${i}`} className={`grid grid-cols-2 gap-x-2 gap-y-1.5 border-b border-border px-3 py-2 lg:items-start ${ADJ_COLUMNS}`}>
                    <div role="cell" className="col-span-2 flex flex-col gap-0.5 lg:col-span-1">
                      <span className="text-xs text-text-muted lg:sr-only">{t('sales:creditNote.grid.invoiceLine')}</span>
                      <Combobox
                        id={`${baseId}-line-${i}`}
                        options={options}
                        value={row.lineId || null}
                        onValueChange={(v) => {
                          setErrors((e) => ({ ...e, [`adj.${row.key}.line`]: '' }));
                          setAdjustment(row.key, { lineId: v ?? '' });
                        }}
                        placeholder={t('sales:creditNote.grid.pickLine')}
                        emptyText={t('sales:creditNote.grid.noLines')}
                        inputClassName={CELL}
                        disabled={disabled}
                        aria-label={t('sales:creditNote.grid.invoiceLineOf', { n: i + 1 })}
                        aria-invalid={Boolean(lineErr)}
                      />
                      {lineErr ? <span className="text-xs text-danger">{lineErr}</span> : null}
                    </div>
                    <Cell label={t('sales:creditNote.grid.leftToCredit')}>
                      <span className="text-sm tabular-nums" data-testid={`left-${i}`}>
                        {rem ? formatMoney(rem.taxable) : '—'}
                      </span>
                    </Cell>
                    <div role="cell" className="flex flex-col gap-0.5">
                      <span className="text-xs text-text-muted lg:sr-only">{t('sales:creditNote.grid.adjustAmount')}</span>
                      <DecimalField
                        id={`${baseId}-amt-${i}`}
                        value={row.amount}
                        onChange={(v) => {
                          const cut = rem ? clampToRemaining(v, rem.taxable, 2) : { value: v, clamped: false };
                          setClamped((c) => ({ ...c, [row.key]: cut.clamped }));
                          setErrors((e) => ({ ...e, [`adj.${row.key}.amount`]: '' }));
                          setAdjustment(row.key, { amount: cut.value });
                        }}
                        maxDp={2}
                        preview={() => null}
                        disabled={disabled}
                        className={CELL}
                        aria-label={t('sales:creditNote.grid.adjustAmountOf', { n: i + 1 })}
                        aria-invalid={Boolean(err)}
                      />
                      {clamped[row.key] && rem ? <span className="text-xs text-warning">{t('sales:creditNote.atMost', { remaining: formatMoney(rem.taxable) })}</span> : null}
                      {err ? <span className="text-xs text-danger">{err}</span> : null}
                    </div>
                    <AmountCell result={result} taxOf={taxOf} label={t('sales:entry.grid.amount')} taxable={t('sales:entry.grid.taxable')} tax={t('sales:entry.grid.tax')} testId={`adjust-amount-${i}`} />
                    <div role="cell" className="flex lg:h-8 lg:items-center">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0"
                        aria-label={t('sales:creditNote.grid.removeLine', { n: i + 1 })}
                        disabled={disabled}
                        onClick={() => setAdjustments((prev) => (prev.length <= 1 ? [newAdjustmentRow()] : prev.filter((r) => r.key !== row.key)))}
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="px-3 py-2">
              <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => setAdjustments((prev) => [...prev, newAdjustmentRow()])}>
                <Plus aria-hidden="true" className="h-4 w-4" />
                {t('sales:creditNote.grid.addLine')}
              </Button>
            </div>
          </SectionCard>
        )}
        {errors['lines'] ? <p className="text-sm text-danger">{fieldError(errors['lines'])}</p> : null}
        <p className="text-xs text-text-subtle">{t('sales:creditNote.liveHint')}</p>
        </div>

        <aside aria-label={t('sales:totals.title')} className="xl:sticky xl:top-20">
          {live ? (
            <SalesTotalsPanel totals={live.totals} regime={doc.taxRegime} stateHalfLabel={doc.stateHalfLabel} breakup={[]} live />
          ) : doc.lines.length > 0 ? (
            <SalesTotalsPanel totals={doc.totals} regime={doc.taxRegime} stateHalfLabel={doc.stateHalfLabel} breakup={doc.breakup} />
          ) : (
            <div className="rounded-lg border border-border bg-surface p-5 text-sm text-text-muted shadow-card" data-testid="sales-totals-empty">
              {t('sales:totals.empty')}
            </div>
          )}
        </aside>
        </div>
        <span className="sr-only">{taxHeader}</span>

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
              {reviewer ? t('sales:entry.saveCorrection') : t('sales:entry.saveDraft')}
            </Button>
</SaveTip>
          ) : null}
          {submitAllowed ? (
            <SaveTip action="submit">
<Button type="button" loading={busy} onClick={() => void saveAndSubmit()}>
              {t('sales:entry.saveAndSubmit')}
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

function AmountCell({
  result,
  taxOf,
  label,
  taxable,
  tax,
  testId,
}: {
  result: { taxableAmount: string; lineTotal: string; cgstAmount: string; sgstAmount: string; igstAmount: string; cessAmount: string } | undefined;
  taxOf: (r: { cgstAmount: string; sgstAmount: string; igstAmount: string; cessAmount: string }) => string;
  label: string;
  taxable: string;
  tax: string;
  testId: string;
}) {
  return (
    <div role="cell" className="flex flex-col items-end gap-0.5 text-right tabular-nums" data-testid={testId}>
      <span className="text-xs text-text-muted lg:sr-only">{label}</span>
      {result ? (
        <>
          <span className="text-sm font-medium text-text">{formatMoney(result.lineTotal)}</span>
          <span className="text-xs text-text-muted">
            {taxable} {formatMoney(result.taxableAmount)}
          </span>
          <span className="text-xs text-text-muted">
            {tax} {formatMoney(taxOf(result))}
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

export const CreditNoteEntry = withLeaveGuard(CreditNoteEntryForm);
