import { PLACE_OF_SUPPLY_CODES } from '@books/shared';
import type { BarcodeLookup, PurchaseDocumentDetail, PurchaseIssue, PurchaseItcEligibility, SalesDiscountKind } from '@books/shared';
import { Keyboard, Plus, Repeat, Trash2, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { PurchaseEntryShortcutSheet } from './PurchaseEntryShortcutSheet.js';
import { askedFor, narrationProps, useEntryRules, usePrintAfterSave } from '../../../entities/company-settings/index.js';
import { useGodownOptions } from '../../../entities/godown/index.js';
import { LedgerCombobox } from '../../../entities/ledger/index.js';
import type { LedgerOption } from '../../../entities/ledger/index.js';
import {
  PurchaseIssuesBanner,
  PurchaseItemCombobox,
  PurchaseSupplierCombobox,
  PurchaseTotalsPanel,
  RcmBadge,
  billPath,
  computeLivePurchaseTotals,
  isBlankPurchaseLine,
  newPurchaseLine,
  purchaseItemFills,
  purchaseItemOption,
  purchaseLinesFromDetail,
  purchaseNonBlankRows,
  purchaseServerFormErrors,
  trimDecimal,
  useInvalidatePurchase,
  usePurchaseDefaults,
  usePurchaseTaxRates,
  validateBill,
} from '../../../entities/purchase-document/index.js';
import type { FormErrors, PurchaseItemOption, PurchaseLineState, PurchaseSuggestion, PurchaseSupplierOption } from '../../../entities/purchase-document/index.js';
import { useFetchReviewStatus, useReviewerName } from '../../../entities/review-item/index.js';
import { IssuePurchaseOrderDialog, useIssuePurchaseOrder } from '../../../features/issue-purchase-order/index.js';
import { LastPrice, QuantityTotals } from '../../../features/item-prices/index.js';
import { LineUnitFields } from '../../../features/line-units/index.js';
import { LotPicker } from '../../../features/pick-lots/index.js';
import { PostPurchaseDocumentDialog, usePostPurchaseBill } from '../../../features/post-purchase-document/index.js';
import { ScanBox } from '../../../features/scan-barcode/index.js';
import { SubmitForReviewDialog, useSubmissionRequired, useSubmitForReview } from '../../../features/submit-for-review/index.js';
import { PartyForm } from '../../../features/upsert-party/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { createBill, createPurchaseOrder, fetchPurchasePdf, updateBill, updatePurchaseOrder } from '../../../shared/api/purchase.js';
import type { BillWriteBody, OrderWriteBody, PurchaseWrite } from '../../../shared/api/purchase.js';
import { useKeyboardShortcuts } from '../../../shared/hooks/useKeyboardShortcuts.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { encodeFieldIssue, enumLabel, stateName, translateApiError, useFieldErrorText, usePurchaseTranslation } from '../../../shared/i18n/index.js';
import { addDaysIso, todayIso } from '../../../shared/lib/dates.js';
import { attemptKeys } from '../../../shared/lib/idempotency.js';
import { OWN_UNIT, stockQuantityText, withQuantity, withScanned } from '../../../shared/lib/lineUnits.js';
import { compareMoney, formatMoney } from '../../../shared/lib/money.js';
import { Alert, Button, DecimalField, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, FormActions, Input, SectionCard, Select, Textarea, toast, SaveTip } from '../../../shared/ui/index.js';
import { withLeaveGuard } from '../../../shared/ui/leaveGuard.js';

export type PurchaseEntryOutcome = 'draft' | 'edited' | 'posted' | 'issued' | 'submitted';

/** The document types this form writes (T-1413 D3): a bill, or a purchase order (no supplier bill fields; Expected date and Terms instead). */
export type PurchaseEntryDocumentType = 'purchase_bill' | 'purchase_order';

export interface PurchaseEntryExtra {
  warnings?: PurchaseIssue[] | undefined;
  reviewer?: string | undefined;
  number?: string | null | undefined;
  submitError?: string | undefined;
}

export interface PurchaseDocumentEntryProps {
  /**
   * `create` / `edit`: the author's form with Save draft, Save & submit and Save & post as the permissions allow.
   * `reviewer`: the review screen's "Correct before approving": Save only, against the client's company.
   */
  mode: 'create' | 'edit' | 'reviewer';
  /** Defaults to a bill. */
  documentType?: PurchaseEntryDocumentType | undefined;
  /** The client the document belongs to (reviewer mode only). Never typed in: it comes from the review item. */
  companyId?: string | undefined;
  /** False when the document already has a review item or direct posting is not allowed: Save draft only. Defaults to true. */
  directActionsAllowed?: boolean | undefined;
  doc?: PurchaseDocumentDetail | undefined;
  /** `create`: values to start from, such as what AI help read from a paper. The person checks and saves them. */
  suggestion?: PurchaseSuggestion | undefined;
  /** Extra header fields for a document type (T-1413, T-1414): rendered in the header grid. */
  headerExtra?: ReactNode;
  onDone: (doc: PurchaseDocumentDetail, outcome: PurchaseEntryOutcome, extra?: PurchaseEntryExtra) => void;
  onCancel: () => void;
  /** After a version conflict: the page reloads the document and rebuilds the form. */
  onReload?: (() => void) | undefined;
}

const COLUMNS = 'xl:grid-cols-[1.75rem_minmax(9rem,2fr)_5rem_6rem_8rem_6.5rem_8rem_3.75rem_minmax(6.5rem,1fr)_2rem]';
const CELL_ORDER = ['item', 'quantity', 'rate', 'discount'] as const;
const cellId = (baseId: string, row: number, col: string): string => `${baseId}-r${row}-${col}`;
const CELL = 'h-8 py-1 text-sm';
const ITC_VALUES: readonly PurchaseItcEligibility[] = ['eligible', 'ineligible', 'reversal'];
const DECIMAL = /^\d+(\.\d{1,4})?$/;

/**
 * Keyboard-first purchase bill entry (T-1411 D4, D5, D6). Header: supplier (GSTIN or "Unregistered" and state shown),
 * the supplier's own bill number and date, the books date, due date (prefilled from the supplier's credit days or the
 * company's terms), place of supply (the company's state, with an inter-state hint), and a "More" section. Line grid:
 * item, quantity, rate, discount (% or amount), GST rate, input tax credit and reverse charge per line, with taxable,
 * tax and total per line computed live by the shared `computePurchaseTax`. Totals panel: taxable, CGST and SGST (UTGST
 * where it applies) or IGST, reverse-charge tax, credit, tax added to cost, round-off and the amount payable. After a
 * save the server's stored figures replace the live ones (the server wins). Actions follow the permissions and the
 * review state: Save draft, Save & submit, Save & post (after a confirmation that lists what will hit the books).
 * Enter moves along the row and adds a line at the end, Ctrl/Cmd+Enter saves the draft, Alt+Backspace removes the
 * line, `?` opens the key list.
 */
function PurchaseDocumentEntryForm({
  mode,
  documentType = 'purchase_bill',
  companyId,
  doc,
  suggestion,
  directActionsAllowed = true,
  headerExtra,
  onDone,
  onCancel,
  onReload,
}: PurchaseDocumentEntryProps) {
  const reviewer = mode === 'reviewer';
  const order = documentType === 'purchase_order';
  const { t } = usePurchaseTranslation();
  const fieldError = useFieldErrorText();
  const baseId = useId();
  const canCreate = usePermission('purchase.create');
  const canEdit = usePermission('purchase.edit');
  const canApprove = usePermission('purchase.approve');
  const canSeeLedgers = usePermission('accounting.view');
  const canAddSupplier = usePermission('masters.create');
  const editing = mode === 'edit' || reviewer;
  const draftAllowed = reviewer ? true : mode === 'create' ? canCreate : canEdit;
  // T-4216 D1: where the company requires review, submitting is the primary action and posting is not offered at all.
  const submissionRequired = useSubmissionRequired(documentType) === 'required';
  const postAllowed = !order && !reviewer && draftAllowed && directActionsAllowed && canApprove && !submissionRequired;
  const submitAllowed = !reviewer && draftAllowed && directActionsAllowed && canCreate;
  /** A purchase order is issued by `purchase.create` holders (Q-PUR-16 A), not `purchase.approve`. */
  const issueAllowed = order && !reviewer && draftAllowed && directActionsAllowed && canCreate && !submissionRequired;

  const rules = useEntryRules(documentType, !reviewer);
  const printAfterSave = usePrintAfterSave(documentType, 'purchase.print', !reviewer);
  const defaultsQuery = usePurchaseDefaults(companyId);
  const defaults = defaultsQuery.data;
  const taxRatesQuery = usePurchaseTaxRates(companyId);
  const taxRates = useMemo(() => taxRatesQuery.data ?? [], [taxRatesQuery.data]);
  const multiGodown = defaults?.multiGodown === true && defaults.inventoryEnabled;
  const godowns = useGodownOptions(multiGodown, companyId);
  const godownOptions = useMemo(() => (godowns.data?.data ?? []).map((g) => ({ value: g.id, label: g.name })), [godowns.data]);
  const inherit = '__inherit__';

  // ------------------------------------------------------------------ form state
  const [supplier, setSupplier] = useState<PurchaseSupplierOption | null>(
    doc
      ? {
          id: doc.supplier.id,
          name: doc.supplier.name,
          gstin: doc.supplierSnapshot.gstin,
          stateCode: doc.supplierSnapshot.stateCode,
          creditDays: null,
        }
      : (suggestion?.supplier ?? null),
  );
  const [date, setDate] = useState(doc?.date ?? todayIso());
  const [supplierBillNumber, setSupplierBillNumber] = useState(doc?.supplierBillNumber ?? suggestion?.supplierBillNumber ?? '');
  const [supplierBillDate, setSupplierBillDate] = useState(doc?.supplierBillDate ?? doc?.date ?? (suggestion?.supplierBillDate || todayIso()));
  const [billDateTouched, setBillDateTouched] = useState(Boolean(doc?.supplierBillDate ?? suggestion?.supplierBillDate));
  const [dueDate, setDueDate] = useState(doc?.dueDate ?? '');
  const [dueTouched, setDueTouched] = useState(Boolean(doc?.dueDate));
  const [placeOfSupply, setPlaceOfSupply] = useState(doc?.placeOfSupply ?? '');
  const [posTouched, setPosTouched] = useState(Boolean(doc));
  const [pricesIncludeTax, setPricesIncludeTax] = useState(doc?.pricesIncludeTax ?? suggestion?.pricesIncludeTax ?? false);
  const [includeTouched, setIncludeTouched] = useState(Boolean(doc ?? suggestion));
  const [roundOffEnabled, setRoundOffEnabled] = useState(doc?.roundOffEnabled ?? true);
  const [roundTouched, setRoundTouched] = useState(Boolean(doc));
  const [supplierBillTotal, setSupplierBillTotal] = useState(doc?.supplierBillTotal ? trimDecimal(doc.supplierBillTotal, 2) : (suggestion?.supplierBillTotal ?? ''));
  const [notes, setNotes] = useState(doc?.notes ?? '');
  const [expectedDate, setExpectedDate] = useState(doc?.expectedDate ?? '');
  const [terms, setTerms] = useState(doc?.terms ?? '');
  const [purchaseLedger, setPurchaseLedger] = useState<LedgerOption | null>(
    doc?.purchaseLedger ? { id: doc.purchaseLedger.id, name: doc.purchaseLedger.name, groupName: '' } : null,
  );
  const [godownId, setGodownId] = useState(doc?.godown?.id ?? '');
  const [moreOpen, setMoreOpen] = useState(false);
  const [lines, setLines] = useState<PurchaseLineState[]>(() => (doc ? purchaseLinesFromDetail(doc) : suggestion && suggestion.lines.length > 0 ? suggestion.lines : [newPurchaseLine()]));
  const [errors, setErrors] = useState<FormErrors>({});
  const [banner, setBanner] = useState<string | null>(null);
  /** The bill already holding this supplier bill number, when the server refused a duplicate (T-4216 D7). */
  const [duplicateOf, setDuplicateOf] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [newSupplierOpen, setNewSupplierOpen] = useState(false);
  const version = useRef(doc?.version ?? 0);
  const [keys] = useState(attemptKeys);
  const focusAfter = useRef<{ row: number; col: string } | null>(null);

  // The company's defaults arrive after first render: fill what the user has not decided yet.
  useEffect(() => {
    if (!defaults || doc) return;
    if (!includeTouched) setPricesIncludeTax(defaults.pricesIncludeTax);
    if (!roundTouched) setRoundOffEnabled(defaults.roundOff.enabled);
  }, [defaults, doc, includeTouched, roundTouched]);
  // The place of supply defaults to the company's own state (Q-PUR-19 A).
  useEffect(() => {
    if (!posTouched && !doc && defaults?.recipient.stateCode && placeOfSupply === '') setPlaceOfSupply(defaults.recipient.stateCode);
  }, [defaults, posTouched, doc, placeOfSupply]);
  // The due date follows the supplier's credit days or the company's terms until the user sets it (T-1402 D3).
  useEffect(() => {
    if (dueTouched || doc) return;
    const days = supplier?.creditDays ?? defaults?.defaultPaymentTermsDays;
    if (days !== undefined && date) setDueDate(addDaysIso(date, days));
  }, [date, supplier, defaults, dueTouched, doc]);
  // The supplier's bill date starts as the books date and never runs past it.
  useEffect(() => {
    if (!billDateTouched && !doc) setSupplierBillDate(date);
    else if (supplierBillDate > date && !doc) setSupplierBillDate(date);
  }, [date, billDateTouched, doc, supplierBillDate]);

  const pickSupplier = (next: PurchaseSupplierOption | null) => {
    setSupplier(next);
    setErrors((e) => ({ ...e, supplierId: '' }));
  };

  const invalidate = useInvalidatePurchase(companyId);
  const post = usePostPurchaseBill();
  const issueMutation = useIssuePurchaseOrder();
  const submitMutation = useSubmitForReview();
  const fetchStatus = useFetchReviewStatus();
  const reviewerName = useReviewerName();
  const [postTarget, setPostTarget] = useState<PurchaseWrite | null>(null);
  const [issueTarget, setIssueTarget] = useState<PurchaseWrite | null>(null);
  const [submitTarget, setSubmitTarget] = useState<{
    saved: PurchaseWrite;
    reviewer: string;
  } | null>(null);
  const dialogFinished = useRef(false);

  // An item's offer is for customers; on a bill the free goods are what the supplier sent.
  const offersOn = false;

  // ------------------------------------------------------------------ lines
  const setLine = (row: number, patch: Partial<PurchaseLineState>) => setLines((prev) => prev.map((l, i) => (i === row ? { ...l, ...patch } : l)));
  const focusCell = useCallback(
    (row: number, col: string) => {
      window.requestAnimationFrame(() => {
        const el = document.getElementById(cellId(baseId, row, col));
        el?.focus();
        // Moving along the row selects the cell's text, as tabbing does, so typing replaces a prefilled value.
        if (el instanceof HTMLInputElement) el.select();
      });
    },
    [baseId],
  );
  const addLine = () => {
    setLines((prev) => [...prev, newPurchaseLine()]);
    focusAfter.current = { row: lines.length, col: 'item' };
  };
  useEffect(() => {
    const target = focusAfter.current;
    if (target && lines.length > target.row) {
      focusAfter.current = null;
      focusCell(target.row, target.col);
    }
  }, [lines.length, focusCell]);
  const removeLine = (row: number) => setLines((prev) => (prev.length <= 1 ? [newPurchaseLine()] : prev.filter((_, i) => i !== row)));

  const pickItem = (row: number, item: PurchaseItemOption | null) => {
    setErrors((e) => ({ ...e, [`lines.${row}.itemId`]: '', [`lines.${row}.taxRateId`]: '' }));
    if (!item) {
      setLine(row, { item: null, lots: [] });
      return;
    }
    // The item fills what it knows: HSN/SAC, GST rate, its description and (where the caller may see rates) its rate.
    // On a line that AI help read from a paper, the paper's rate and GST stay.
    const read = lines[row]?.readAs ? lines[row] : undefined;
    const fills = purchaseItemFills(item);
    setLine(row, {
      ...fills,
      ...(read?.taxRateId ? { taxRateId: read.taxRateId } : {}),
      ...(read?.rate ? { rate: read.rate } : {}),
      ...(lines[row]?.description ? { description: lines[row].description } : {}),
      ...withQuantity(OWN_UNIT, item, lines[row]?.quantity ?? '', offersOn),
    });
    focusCell(row, 'quantity');
  };
  const addScanned = (found: BarcodeLookup) => {
    const item = purchaseItemOption(found.item);
    setLines((prev) => withScanned(prev, found, () => ({ ...newPurchaseLine(), ...purchaseItemFills(item) }), isBlankPurchaseLine, offersOn));
  };

  // ------------------------------------------------------------------ live totals
  const recipient = defaults?.recipient ?? doc?.recipient ?? null;
  // Fail closed: until the company's profile has answered, ITC and reverse charge are not offered.
  const recipientRegistered = Boolean(recipient?.gstin);
  const recipientKnown = recipient !== null;
  const supplierRegistered = Boolean(supplier?.gstin);
  const live = useMemo(
    () =>
      computeLivePurchaseTotals({
        lines,
        taxRates,
        supplier: supplier ? { stateCode: supplier.stateCode, registered: supplierRegistered } : null,
        placeOfSupply,
        pricesIncludeTax,
        roundOff: roundOffEnabled,
        recipientRegistered,
      }),
    [lines, taxRates, supplier, supplierRegistered, placeOfSupply, pricesIncludeTax, roundOffEnabled, recipientRegistered],
  );
  const interState = Boolean(supplier && supplier.stateCode && placeOfSupply && supplier.stateCode !== placeOfSupply);
  const filled = lines.filter((l) => !isBlankPurchaseLine(l));
  const allRcm = filled.length > 0 && filled.every((l) => l.reverseCharge);
  const mismatch = (() => {
    const entered = supplierBillTotal.trim();
    if (!DECIMAL.test(entered)) return null;
    const computed = live?.result.totals.grandTotal ?? doc?.totals.grandTotal;
    if (computed === undefined || (!live && !doc)) return null;
    return compareMoney(entered, computed) === 0 ? null : { expected: entered, computed };
  })();

  // ------------------------------------------------------------------ save
  const buildDraft = (requireBillNumber: boolean) => ({
    supplierId: supplier?.id ?? null,
    date,
    supplierBillNumber: order ? '' : supplierBillNumber,
    supplierBillDate: order ? '' : supplierBillDate,
    dueDate: order ? '' : dueDate,
    placeOfSupply,
    pricesIncludeTax,
    roundOffEnabled,
    supplierBillTotal: order ? '' : supplierBillTotal,
    purchaseLedgerId: canSeeLedgers && !order ? (purchaseLedger?.id ?? null) : null,
    godownId,
    multiGodown,
    notes,
    recipientRegistered,
    requireBillNumber,
    lines,
  });

  function showServerError(error: unknown) {
    if (error instanceof ApiError) {
      const mapped = purchaseServerFormErrors(error.fieldIssues, error.reason, error.params, purchaseNonBlankRows(lines));
      if (Object.keys(mapped).length > 0) setErrors((prev) => ({ ...prev, ...mapped }));
      if (error.status === 409 && (error.reason === 'PURCHASE_VERSION_CONFLICT' || error.reason === 'REVIEW_DOCUMENT_LOCKED')) setStale(true);
    }
    setBanner(translateApiError(error));
    const other = error instanceof ApiError && error.reason === 'PURCHASE_SUPPLIER_BILL_DUPLICATE' ? error.params?.['billId'] : undefined;
    setDuplicateOf(typeof other === 'string' && other !== '' ? other : null);
  }

  async function save(requireBillNumber: boolean): Promise<PurchaseWrite | null> {
    setBanner(null);
    setDuplicateOf(null);
    setStale(false);
    if (!placeOfSupply) {
      setErrors({ placeOfSupply: 'REQUIRED' });
      setBanner(t('purchase:entry.fixErrors'));
      return null;
    }
    const built = validateBill(buildDraft(order ? false : requireBillNumber));
    if (order && expectedDate && date && expectedDate < date) built.errors['expectedDate'] = encodeFieldIssue({ code: 'DATE_RANGE_INVALID' });
    setErrors(built.errors);
    if (!built.body || Object.keys(built.errors).length > 0) {
      setBanner(t('purchase:entry.fixErrors'));
      return null;
    }
    // An order's body is the header and lines only, plus Expected date and Terms: the bill-only fields are dropped.
    const orderBody = (): OrderWriteBody => {
      const { supplierBillNumber: _n, supplierBillDate: _d, supplierBillTotal: _t, dueDate: _due, purchaseLedgerId: _l, ...rest } = built.body as BillWriteBody;
      return { ...rest, expectedDate: expectedDate || null, terms: terms.trim() || null };
    };
    setBusy(true);
    try {
      const body = built.body;
      const saved = order
        ? !editing || !doc
          ? await createPurchaseOrder(orderBody(), keys.keyFor(orderBody()))
          : await updatePurchaseOrder(doc.id, orderBody(), version.current, companyId)
        : !editing || !doc
          ? await createBill(body, keys.keyFor(body))
          : await updateBill(doc.id, body, version.current, companyId);
      version.current = saved.document.version;
      keys.saved();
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
    if (saved)
      onDone(saved.document, reviewer || editing ? 'edited' : 'draft', {
        warnings: saved.warnings,
      });
  }

  /** Saves the draft, then the post confirmation shows the server's warnings and the voucher lines for exactly what was saved. */
  async function saveAndPost() {
    if (!postAllowed || busy) return;
    const saved = await save(true);
    if (!saved) return;
    dialogFinished.current = false;
    setPostTarget(saved);
  }

  /** Saves the draft order, then the issue confirmation shows exactly what was saved. */
  async function saveAndIssue() {
    if (!issueAllowed || busy) return;
    const saved = await save(false);
    if (!saved) return;
    dialogFinished.current = false;
    setIssueTarget(saved);
  }

  async function confirmIssue() {
    if (!issueTarget) return;
    const result = await issueMutation.mutateAsync({
      id: issueTarget.document.id,
      expectedVersion: issueTarget.document.version,
    });
    dialogFinished.current = true;
    toast({
      tone: 'success',
      title: t('purchase:order.toast.issued', { number: result.document.number ?? '' }),
    });
    printAfterSave(() => fetchPurchasePdf(documentType, result.document.id));
    onDone(result.document, 'issued', { warnings: result.warnings });
  }

  async function confirmPost() {
    if (!postTarget) return;
    const result = await post.mutateAsync({
      id: postTarget.document.id,
      expectedVersion: postTarget.document.version,
    });
    dialogFinished.current = true;
    toast({
      tone: 'success',
      title: t('purchase:toast.posted', { number: result.document.number ?? '' }),
    });
    printAfterSave(() => fetchPurchasePdf(documentType, result.document.id));
    onDone(result.document, 'posted', { warnings: result.warnings });
  }

  async function submitSaved(saved: PurchaseWrite, who: string) {
    dialogFinished.current = true;
    try {
      const response = await submitMutation.mutateAsync({
        documentType,
        documentId: saved.document.id,
        documentVersion: saved.document.version,
      });
      const number = response.item.documentNumber ?? saved.document.number;
      toast({
        tone: 'success',
        title: number ? t('purchase:toast.submittedNumbered', { number, reviewer: who }) : t('purchase:toast.submitted', { reviewer: who }),
      });
      onDone(saved.document, 'submitted', { reviewer: who, number });
    } catch (error) {
      // The draft stays; the document page shows it with the reason and the Submit button.
      onDone(saved.document, 'draft', {
        warnings: saved.warnings,
        submitError: translateApiError(error),
      });
    }
  }

  /** Review turned out to be on when posting: submit the saved draft instead. */
  async function submitInstead() {
    const target = postTarget ?? issueTarget;
    if (!target) return;
    const status = await fetchStatus(documentType, target.document.id);
    await submitSaved(target, reviewerName.ofStatus(status));
  }

  async function saveAndSubmit() {
    if (!submitAllowed || busy) return;
    const saved = await save(true);
    if (!saved) return;
    try {
      const status = await fetchStatus(documentType, saved.document.id);
      if (!status.capabilities.canSubmit) {
        onDone(saved.document, 'draft', { warnings: saved.warnings });
        return;
      }
      dialogFinished.current = false;
      setSubmitTarget({ saved, reviewer: reviewerName.ofStatus(status) });
    } catch (error) {
      onDone(saved.document, 'draft', {
        warnings: saved.warnings,
        submitError: translateApiError(error),
      });
    }
  }

  // ------------------------------------------------------------------ keyboard
  const rowOf = (target: HTMLElement): number => Number(target.closest('[data-row]')?.getAttribute('data-row') ?? lines.length - 1);

  function onGridKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (event.key === 'Backspace' && event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      const row = rowOf(target);
      removeLine(row);
      focusCell(Math.max(0, Math.min(row, lines.length - 2)), 'item');
      return;
    }
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    // A combobox or select owns its Enter; a button keeps meaning "press".
    if (target.tagName !== 'INPUT' || target.getAttribute('role') === 'combobox' || (target as HTMLInputElement).type === 'checkbox') return;
    event.preventDefault();
    const row = rowOf(target);
    const col = CELL_ORDER.find((c) => target.id === cellId(baseId, row, c));
    const next = col ? CELL_ORDER[CELL_ORDER.indexOf(col) + 1] : undefined;
    if (next) focusCell(row, next);
    else if (row >= lines.length - 1) addLine();
    else focusCell(row + 1, 'item');
  }

  function onFormKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void saveDraft();
    }
  }
  useKeyboardShortcuts({ '?': () => setHelpOpen(true) });

  // ------------------------------------------------------------------ view helpers
  const disabled = busy || !draftAllowed;
  const itcDisabled = disabled || !recipientRegistered;
  const posOptions = useMemo(
    () =>
      PLACE_OF_SUPPLY_CODES.map((code) => ({
        value: code,
        label: `${stateName(t, code)} (${code})`,
      })),
    [t],
  );
  const rateOptionsFor = (current: string) => {
    const active = taxRates.filter((r) => r.status === 'active').map((r) => ({ value: r.id, label: r.name }));
    if (current && !active.some((o) => o.value === current)) {
      const known = taxRates.find((r) => r.id === current);
      if (known) active.push({ value: known.id, label: known.name });
    }
    return active;
  };
  const discountKinds: Array<{ value: SalesDiscountKind; label: string }> = [
    { value: 'percent', label: t('purchase:entry.grid.discountPercent') },
    { value: 'amount', label: t('purchase:entry.grid.discountAmount') },
  ];
  const itcOptions = ITC_VALUES.map((v) => ({
    value: v,
    label: enumLabel(t, 'itcEligibility', v),
  }));
  const issueNames = {
    item: (id: string) => lines.find((l) => l.item?.id === id)?.item?.name,
    godown: (id: string) => godownOptions.find((g) => g.value === id)?.label,
  };
  const serverTotals = doc?.totals;
  const toggleAllRcm = () => setLines((prev) => prev.map((l) => ({ ...l, reverseCharge: !allRcm })));

  return (
    <>
      <div className="flex flex-col gap-6" onKeyDown={onFormKeyDown}>
        {banner ? (
          <Alert
            tone="danger"
            title={banner}
            description={
              duplicateOf ? (
                <Link to={billPath(duplicateOf)} className="font-medium underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {t('purchase:issues.openOtherBill')}
                </Link>
              ) : stale && onReload ? (
                <Button type="button" variant="outline" size="sm" onClick={onReload}>
                  {t('purchase:entry.reload')}
                </Button>
              ) : undefined
            }
          />
        ) : null}
        {defaults && !defaults.recipient.stateCode ? <Alert tone="warning" title={t('purchase:entry.noCompanyState')} /> : null}
        {doc ? <PurchaseIssuesBanner blocking={doc.issues.blocking} warnings={doc.issues.warnings} names={issueNames} /> : null}
        {supplier && !supplierRegistered ? (
          <p className="rounded-md border border-border bg-surface-muted px-3 py-2 text-sm text-text-muted" data-testid="unregistered-banner">
            {t('purchase:entry.unregisteredSupplier')}
          </p>
        ) : null}
        {recipientKnown && !recipientRegistered ? (
          <p className="rounded-md border border-border bg-surface-muted px-3 py-2 text-sm text-text-muted" data-testid="no-gstin-banner">
            {t('purchase:entry.noCompanyGstin')}
          </p>
        ) : null}

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start xl:group-data-[paper-beside=true]/shell:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-6">
        <SectionCard title={order ? t('purchase:order.entry.section.supplier') : t('purchase:entry.section.supplier')}>
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          <Field label={t('purchase:entry.supplier')} error={fieldError(errors['supplierId'])} id={`${baseId}-supplier`}>
            <PurchaseSupplierCombobox
              id={`${baseId}-supplier`}
              value={supplier}
              onChange={pickSupplier}
              {...(companyId ? { companyId } : {})}
              autoSelect
              disabled={disabled}
              aria-invalid={Boolean(errors['supplierId'])}
            />
            {supplier ? (
              <span className="text-xs text-text-muted" data-testid="supplier-facts">
                {[supplier.gstin ?? t('purchase:supplier.unregistered'), stateName(t, supplier.stateCode)].filter(Boolean).join(' · ')}
              </span>
            ) : null}
            {canAddSupplier && !reviewer ? (
              <button
                type="button"
                onClick={() => setNewSupplierOpen(true)}
                className="self-start rounded-sm text-xs font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t('purchase:entry.newSupplier')}
              </button>
            ) : null}
          </Field>
          {order ? null : (
            <>
              <Field label={t('purchase:entry.supplierBillNumber')} error={fieldError(errors['supplierBillNumber'])} id={`${baseId}-sbn`}>
                <Input
                  id={`${baseId}-sbn`}
                  value={supplierBillNumber}
                  maxLength={40}
                  autoComplete="off"
                  disabled={disabled}
                  onChange={(e) => {
                    setSupplierBillNumber(e.target.value);
                    setErrors((prev) => ({ ...prev, supplierBillNumber: '' }));
                  }}
                  aria-invalid={Boolean(errors['supplierBillNumber'])}
                />
              </Field>
              <Field label={t('purchase:entry.supplierBillDate')} error={fieldError(errors['supplierBillDate'])} id={`${baseId}-sbd`}>
                <Input
                  id={`${baseId}-sbd`}
                  type="date"
                  value={supplierBillDate}
                  max={date}
                  disabled={disabled}
                  onChange={(e) => {
                    setBillDateTouched(true);
                    setSupplierBillDate(e.target.value);
                  }}
                  aria-invalid={Boolean(errors['supplierBillDate'])}
                />
              </Field>
            </>
          )}
          <Field label={order ? t('purchase:order.entry.date') : t('purchase:entry.date')} error={fieldError(errors['date'])} id={`${baseId}-date`}>
            <Input id={`${baseId}-date`} type="date" value={date} disabled={disabled} onChange={(e) => setDate(e.target.value)} aria-invalid={Boolean(errors['date'])} />
          </Field>
          {order ? (
            <Field label={t('purchase:order.entry.expectedDate')} error={fieldError(errors['expectedDate'])} id={`${baseId}-expected`}>
              <Input
                id={`${baseId}-expected`}
                type="date"
                value={expectedDate}
                min={date}
                disabled={disabled}
                onChange={(e) => {
                  setExpectedDate(e.target.value);
                  setErrors((prev) => ({ ...prev, expectedDate: '' }));
                }}
                aria-invalid={Boolean(errors['expectedDate'])}
              />
            </Field>
          ) : (
            <Field label={t('purchase:entry.dueDate')} error={fieldError(errors['dueDate'])} id={`${baseId}-due`}>
              <Input
                id={`${baseId}-due`}
                type="date"
                value={dueDate}
                min={date}
                disabled={disabled}
                onChange={(e) => {
                  setDueTouched(true);
                  setDueDate(e.target.value);
                }}
                aria-invalid={Boolean(errors['dueDate'])}
              />
            </Field>
          )}
          <Field label={t('purchase:entry.placeOfSupply')} error={fieldError(errors['placeOfSupply'])} id={`${baseId}-pos`}>
            <Select
              id={`${baseId}-pos`}
              options={posOptions}
              value={placeOfSupply}
              placeholder={t('purchase:entry.pickState')}
              disabled={disabled}
              onValueChange={(v) => {
                setPosTouched(true);
                setPlaceOfSupply(v);
              }}
              aria-invalid={Boolean(errors['placeOfSupply'])}
            />
            {interState ? (
              <span className="text-xs font-medium text-info" data-testid="inter-state-hint">
                {t('purchase:entry.interState')}
              </span>
            ) : supplier && placeOfSupply ? (
              <span className="text-xs text-text-muted">{t('purchase:entry.intraState')}</span>
            ) : null}
          </Field>
          {headerExtra}
        </div>
        </SectionCard>

        <div className="rounded-lg border border-border bg-surface shadow-card">
          <button
            type="button"
            aria-expanded={moreOpen}
            aria-controls={`${baseId}-more`}
            onClick={() => setMoreOpen((v) => !v)}
            className="flex w-full items-center justify-between rounded-md px-4 py-2 text-sm font-medium text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t('purchase:entry.more')}
            <span aria-hidden="true" className="text-text-muted">
              {moreOpen ? '−' : '+'}
            </span>
          </button>
          <div id={`${baseId}-more`} className={moreOpen ? 'grid gap-3 border-t border-border p-4 md:grid-cols-2' : 'hidden'}>
            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 text-sm text-text">
                <input
                  type="checkbox"
                  checked={pricesIncludeTax}
                  disabled={disabled}
                  onChange={(e) => {
                    setIncludeTouched(true);
                    setPricesIncludeTax(e.target.checked);
                  }}
                  className="h-4 w-4 accent-primary"
                />
                {t('purchase:entry.pricesIncludeTax')}
              </label>
              <label className="flex items-center gap-2 text-sm text-text">
                <input
                  type="checkbox"
                  checked={roundOffEnabled}
                  disabled={disabled}
                  onChange={(e) => {
                    setRoundTouched(true);
                    setRoundOffEnabled(e.target.checked);
                  }}
                  className="h-4 w-4 accent-primary"
                />
                {t('purchase:entry.roundOff')}
              </label>
            </div>
            {order ? null : (
              <>
                <Field label={t('purchase:entry.supplierBillTotal')} error={fieldError(errors['supplierBillTotal'])} id={`${baseId}-sbt`}>
                  <DecimalField
                    id={`${baseId}-sbt`}
                    value={supplierBillTotal}
                    onChange={setSupplierBillTotal}
                    maxDp={2}
                    preview={() => null}
                    disabled={disabled}
                    aria-invalid={Boolean(errors['supplierBillTotal'])}
                  />
                  <span className="text-xs text-text-muted">{t('purchase:entry.supplierBillTotalHint')}</span>
                </Field>
                {canSeeLedgers ? (
                  <Field label={t('purchase:entry.purchaseLedger')} error={fieldError(errors['purchaseLedgerId'])} id={`${baseId}-ledger`}>
                    <LedgerCombobox
                      id={`${baseId}-ledger`}
                      value={purchaseLedger}
                      onChange={setPurchaseLedger}
                      {...(companyId ? { companyId } : {})}
                      clearable
                      disabled={disabled}
                      placeholder={defaults?.purchaseLedger?.name ?? t('purchase:entry.purchaseLedgerDefault')}
                    />
                  </Field>
                ) : null}
              </>
            )}
            {multiGodown ? (
              <Field label={t('purchase:entry.godown')} id={`${baseId}-godown`}>
                <Select
                  id={`${baseId}-godown`}
                  options={godownOptions}
                  value={godownId}
                  placeholder={defaults?.defaultGodown?.name ?? t('purchase:entry.pickGodown')}
                  disabled={disabled}
                  onValueChange={setGodownId}
                />
              </Field>
            ) : null}
          </div>
        </div>

        <SectionCard title={t('purchase:entry.section.items')} className="overflow-hidden" bodyClassName="p-0">
          {companyId ? null : <ScanBox onFound={addScanned} disabled={disabled} className="border-b border-border p-3" />}
          <div className="overflow-x-auto">
          <div role="table" aria-label={order ? t('purchase:order.entry.grid') : t('purchase:entry.grid.label')} className="flex flex-col xl:min-w-[62rem]" onKeyDown={onGridKeyDown}>
            <div role="row" className={`hidden gap-2 rounded-t-md bg-header px-3 py-2 text-sm font-semibold text-header-foreground xl:grid ${COLUMNS}`}>
              <span role="columnheader" className="text-center">
                {t('purchase:entry.grid.number')}
              </span>
              <span role="columnheader">{t('purchase:entry.grid.item')}</span>
              <span role="columnheader" className="text-right">
                {t('purchase:entry.grid.quantity')}
              </span>
              <span role="columnheader" className="text-right">
                {t('purchase:entry.grid.rate')}
              </span>
              <span role="columnheader">{t('purchase:entry.grid.discount')}</span>
              <span role="columnheader">{t('purchase:entry.grid.gst')}</span>
              <span role="columnheader">{t('purchase:entry.grid.itc')}</span>
              <span role="columnheader">{t('purchase:entry.grid.rcm')}</span>
              <span role="columnheader" className="text-right">
                {t('purchase:entry.grid.amount')}
              </span>
              <span role="columnheader">
                <span className="sr-only">{t('purchase:entry.grid.actions')}</span>
              </span>
            </div>
            {lines.map((line, row) => {
              const n = row + 1;
              const itemError = fieldError(errors[`lines.${row}.itemId`]);
              const qtyError = fieldError(errors[`lines.${row}.quantity`]);
              const rateError = fieldError(errors[`lines.${row}.rate`]);
              const discountError = fieldError(errors[`lines.${row}.discount`]);
              const gstError = errors[`lines.${row}.taxRateId`] ? (fieldError(errors[`lines.${row}.taxRateId`]) ?? undefined) : undefined;
              const hsnError = fieldError(errors[`lines.${row}.hsnCode`]);
              const result = live && live.rowIndex.has(row) ? live.result.lines[live.rowIndex.get(row) as number] : undefined;
              const overRemaining = doc && line.serverLineNo > 0 ? remainingWarning(doc, line.serverLineNo) : null;
              const rcm = recipientRegistered && line.reverseCharge;
              return (
                <div
                  key={line.key}
                  role="row"
                  data-row={row}
                  className={`grid animate-in grid-cols-2 gap-x-2 gap-y-1.5 border-b border-border px-3 py-2 duration-fast fade-in xl:items-start xl:py-1.5 ${COLUMNS}`}
                >
                  <div className="col-span-2 flex items-center justify-between xl:hidden">
                    <span className="text-xs font-medium text-text-muted">{t('purchase:entry.grid.lineN', { n })}</span>
                    <RemoveButton disabled={disabled} onClick={() => removeLine(row)} label={t('purchase:entry.grid.removeLine', { n })} />
                  </div>
                  <span role="cell" className="hidden h-8 items-center justify-center text-xs tabular-nums text-text-subtle xl:flex">
                    {n}
                  </span>
                  <div role="cell" className="col-span-2 flex flex-col gap-0.5 xl:col-span-1">
                    <span className="text-xs text-text-muted xl:sr-only">{t('purchase:entry.grid.item')}</span>
                    <PurchaseItemCombobox
                      id={cellId(baseId, row, 'item')}
                      value={line.item}
                      onChange={(item) => pickItem(row, item)}
                      {...(companyId ? { companyId } : {})}
                      inputClassName={CELL}
                      autoSelect
                      openOnFocus={false}
                      disabled={disabled}
                      aria-label={t('purchase:entry.grid.itemOf', { n })}
                      aria-invalid={Boolean(itemError)}
                    />
                    {itemError ? <span className="text-xs text-danger">{itemError}</span> : null}
                    {line.readAs ? <span className="break-words text-xs text-text-muted">{t('purchase:entry.grid.readAs', { text: line.readAs })}</span> : null}
                  </div>
                  <div role="cell" className="flex flex-col gap-0.5">
                    <span className="text-xs text-text-muted xl:sr-only">{t('purchase:entry.grid.quantity')}</span>
                    <DecimalField
                      id={cellId(baseId, row, 'quantity')}
                      value={line.quantity}
                      onChange={(quantity) => setLine(row, withQuantity(line, line.item, quantity, offersOn))}
                      maxDp={4}
                      preview={() => null}
                      disabled={disabled}
                      className={CELL}
                      aria-label={t('purchase:entry.grid.quantityOf', { n })}
                      aria-invalid={Boolean(qtyError)}
                    />
                    <LineUnitFields item={line.item} line={line} onChange={(patch) => setLine(row, patch)} n={n} disabled={disabled} unitFixed={line.sourceLineId !== ''} freeError={fieldError(errors[`lines.${row}.freeQuantity`])} />
                    {qtyError ? <span className="text-xs text-danger">{qtyError}</span> : null}
                    {!order && line.item?.itemType === 'goods' ? (
                      <LotPicker item={line.item} quantity={stockQuantityText(line)} godownId={multiGodown ? line.godownId || godownId : undefined} direction="in" value={line.lots} onChange={(lots) => setLine(row, { lots })} disabled={disabled} companyId={companyId} />
                    ) : null}
                    {line.sourceLabel ? (
                      <span className="text-xs text-text-muted" data-testid={`source-${row}`}>
                        {t('purchase:entry.grid.fromSource', { number: line.sourceLabel })}
                      </span>
                    ) : null}
                    {overRemaining ? (
                      <span className="inline-flex items-start gap-1 text-xs text-warning" data-testid={`over-remaining-${row}`}>
                        <TriangleAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        {t('purchase:warning.PURCHASE_CONVERSION_EXCEEDS_REMAINING', {
                          lineNo: n,
                          remaining: overRemaining,
                        })}
                      </span>
                    ) : null}
                  </div>
                  <div role="cell" className="flex flex-col gap-0.5">
                    <span className="text-xs text-text-muted xl:sr-only">{t('purchase:entry.grid.rate')}</span>
                    <DecimalField
                      id={cellId(baseId, row, 'rate')}
                      value={line.rate}
                      onChange={(rate) => setLine(row, { rate })}
                      maxDp={4}
                      preview={() => null}
                      disabled={disabled}
                      className={CELL}
                      aria-label={t('purchase:entry.grid.rateOf', { n })}
                      aria-invalid={Boolean(rateError)}
                    />
                    {rateError ? <span className="text-xs text-danger">{rateError}</span> : null}
                    {line.item ? (
                      <LastPrice
                        side="purchase"
                        item={line.item}
                        party={supplier}
                        companyId={companyId}
                        pricesIncludeTax={pricesIncludeTax}
                        fill={rules.lastRate && line.serverLineNo === 0 && !line.readAs}
                        unitFactor={line.unitFactor}
                        onRate={(rate) => setLine(row, { rate })}
                        disabled={disabled}
                      />
                    ) : null}
                  </div>
                  <div role="cell" className="flex flex-col gap-0.5">
                    <span className="text-xs text-text-muted xl:sr-only">{t('purchase:entry.grid.discount')}</span>
                    <div className="grid grid-cols-[1fr_3.5rem] gap-1">
                      <DecimalField
                        id={cellId(baseId, row, 'discount')}
                        value={line.discountValue}
                        onChange={(discountValue) => setLine(row, { discountValue })}
                        maxDp={4}
                        preview={() => null}
                        disabled={disabled}
                        className={CELL}
                        aria-label={t('purchase:entry.grid.discountOf', { n })}
                        aria-invalid={Boolean(discountError)}
                      />
                      <Select
                        options={discountKinds}
                        value={line.discountKind}
                        disabled={disabled}
                        onValueChange={(k) => setLine(row, { discountKind: k === 'amount' ? 'amount' : 'percent' })}
                        aria-label={t('purchase:entry.grid.discountKindOf', { n })}
                        className={`${CELL} px-1.5`}
                      />
                    </div>
                    {discountError ? <span className="text-xs text-danger">{discountError}</span> : null}
                  </div>
                  <div role="cell" className="flex flex-col gap-0.5">
                    <span className="text-xs text-text-muted xl:sr-only">{t('purchase:entry.grid.gst')}</span>
                    <Select
                      id={cellId(baseId, row, 'gst')}
                      options={rateOptionsFor(line.taxRateId)}
                      value={line.taxRateId}
                      placeholder={t('purchase:entry.grid.pickRate')}
                      disabled={disabled}
                      onValueChange={(taxRateId) => {
                        setErrors((e) => ({ ...e, [`lines.${row}.taxRateId`]: '' }));
                        setLine(row, { taxRateId });
                      }}
                      aria-label={t('purchase:entry.grid.gstOf', { n })}
                      aria-invalid={Boolean(gstError)}
                      className={CELL}
                    />
                    {gstError ? (
                      <span className="text-xs text-danger" role="alert">
                        {t('purchase:entry.grid.gstRequired')}
                      </span>
                    ) : null}
                  </div>
                  <div role="cell" className="flex flex-col gap-0.5">
                    <span className="text-xs text-text-muted xl:sr-only">{t('purchase:entry.grid.itc')}</span>
                    <Select
                      id={cellId(baseId, row, 'itc')}
                      options={itcOptions}
                      value={line.itc}
                      disabled={itcDisabled}
                      onValueChange={(v) => setLine(row, { itc: ITC_VALUES.find((o) => o === v) ?? 'eligible' })}
                      aria-label={t('purchase:entry.grid.itcOf', { n })}
                      className={CELL}
                    />
                    {!recipientRegistered && recipientKnown ? <span className="text-xs text-text-muted">{t('purchase:entry.grid.itcNoGstin')}</span> : null}
                  </div>
                  <div role="cell" className="flex flex-col gap-0.5">
                    <span className="text-xs text-text-muted xl:sr-only">{t('purchase:entry.grid.rcm')}</span>
                    <label className="flex h-8 items-center gap-1.5 text-sm text-text">
                      <input
                        id={cellId(baseId, row, 'rcm')}
                        type="checkbox"
                        checked={rcm}
                        disabled={itcDisabled}
                        onChange={(e) => setLine(row, { reverseCharge: e.target.checked })}
                        aria-label={t('purchase:entry.grid.rcmOf', { n })}
                        className="h-4 w-4 accent-primary"
                      />
                      <span className="xl:sr-only">{t('purchase:entry.grid.rcmShort')}</span>
                    </label>
                  </div>
                  <div role="cell" className="col-span-2 flex flex-col items-end gap-0.5 text-right tabular-nums xl:col-span-1" data-testid={`line-amount-${row}`}>
                    <span className="text-xs text-text-muted xl:sr-only">{t('purchase:entry.grid.amount')}</span>
                    {result ? (
                      <>
                        <span className="text-sm font-medium text-text">{formatMoney(result.lineTotal)}</span>
                        <span className="text-xs text-text-muted">
                          {t('purchase:entry.grid.taxable')} {formatMoney(result.taxableAmount)}
                        </span>
                        <span className="text-xs text-text-muted">
                          {t('purchase:entry.grid.tax')} {formatMoney(result.lineTax)}
                        </span>
                        {rcm ? <RcmBadge /> : null}
                      </>
                    ) : (
                      <span aria-hidden="true" className="flex h-8 items-center text-text-subtle">
                        —
                      </span>
                    )}
                  </div>
                  <div role="cell" className="hidden xl:flex xl:h-8 xl:items-center">
                    <RemoveButton disabled={disabled} onClick={() => removeLine(row)} label={t('purchase:entry.grid.removeLine', { n })} />
                  </div>
                  <div role="cell" className="col-span-2 grid grid-cols-2 gap-2 xl:col-span-7 xl:col-start-2 xl:grid-cols-[minmax(10rem,2fr)_7rem_minmax(8rem,1fr)]">
                    <div className="col-span-2 flex flex-col gap-0.5 xl:col-span-1">
                      <span className="text-xs text-text-muted xl:sr-only">{t('purchase:entry.grid.description')}</span>
                      <Input
                        id={cellId(baseId, row, 'description')}
                        value={line.description}
                        maxLength={500}
                        disabled={disabled}
                        autoComplete="off"
                        placeholder={t('purchase:entry.grid.description')}
                        onChange={(e) => setLine(row, { description: e.target.value })}
                        aria-label={t('purchase:entry.grid.descriptionOf', { n })}
                        className={CELL}
                      />
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-xs text-text-muted xl:sr-only">{t('purchase:entry.grid.hsn')}</span>
                      <Input
                        id={cellId(baseId, row, 'hsn')}
                        value={line.hsnCode}
                        maxLength={8}
                        inputMode="numeric"
                        disabled={disabled}
                        autoComplete="off"
                        placeholder={t('purchase:entry.grid.hsn')}
                        onChange={(e) => setLine(row, { hsnCode: e.target.value.replace(/\D/g, '') })}
                        aria-label={t('purchase:entry.grid.hsnOf', { n })}
                        aria-invalid={Boolean(hsnError)}
                        className={CELL}
                      />
                      {hsnError ? <span className="text-xs text-danger">{hsnError}</span> : null}
                    </div>
                    {multiGodown ? (
                      <div className="flex flex-col gap-0.5">
                        <span className="text-xs text-text-muted xl:sr-only">{t('purchase:entry.grid.godown')}</span>
                        <Select
                          id={cellId(baseId, row, 'godown')}
                          options={[{ value: inherit, label: t('purchase:entry.grid.godownInherit') }, ...godownOptions]}
                          value={line.godownId || inherit}
                          disabled={disabled}
                          onValueChange={(g) => setLine(row, { godownId: g === inherit ? '' : g })}
                          aria-label={t('purchase:entry.grid.godownOf', { n })}
                          className={CELL}
                        />
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={addLine}>
                <Plus aria-hidden="true" className="h-4 w-4" />
                {t('purchase:entry.addLine')}
              </Button>
              <QuantityTotals lines={lines.map((l) => ({ quantity: l.quantity, unit: l.unit || l.item?.unit }))} />
              <Button type="button" variant="ghost" size="sm" disabled={itcDisabled} aria-pressed={allRcm} onClick={toggleAllRcm}>
                <Repeat aria-hidden="true" className="h-4 w-4" />
                {allRcm ? t('purchase:entry.rcmAllOff') : t('purchase:entry.rcmAll')}
              </Button>
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={() => setHelpOpen(true)}>
              <Keyboard aria-hidden="true" className="h-4 w-4" />
              {t('purchase:entry.shortcutsButton')}
            </Button>
          </div>
        </SectionCard>
        {errors['lines'] ? <p className="text-sm text-danger">{fieldError(errors['lines'])}</p> : null}

        <SectionCard title={t('purchase:entry.section.notes')}>
          <div className="grid gap-4 md:grid-cols-2">
            {order ? (
              <Field label={t('purchase:order.entry.terms')} id={`${baseId}-terms`}>
                <Textarea id={`${baseId}-terms`} value={terms} maxLength={2000} rows={3} disabled={disabled} onChange={(e) => setTerms(e.target.value)} />
                <span className="text-xs text-text-muted">{t('purchase:order.entry.termsHint')}</span>
              </Field>
            ) : null}
            <Field label={askedFor(t('purchase:entry.notes'), rules.narrationRequired)} id={`${baseId}-notes`}>
              <Textarea {...narrationProps(rules)} id={`${baseId}-notes`} value={notes} maxLength={2000} rows={3} disabled={disabled} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </div>
        </SectionCard>
        <p className="text-xs text-text-subtle">{t('purchase:entry.shortcuts')}</p>
        </div>

        <aside aria-label={t('purchase:totals.title')} className="xl:sticky xl:top-20">
          {live ? (
            <PurchaseTotalsPanel
              totals={live.result.totals}
              regime={live.result.regime}
              stateHalfLabel={live.result.stateHalfLabel}
              breakup={live.result.breakup}
              live
              mismatch={mismatch}
            />
          ) : serverTotals && doc ? (
            <PurchaseTotalsPanel totals={serverTotals} regime={doc.taxRegime} stateHalfLabel={doc.stateHalfLabel} breakup={doc.breakup} mismatch={mismatch} />
          ) : (
            <div className="rounded-lg border border-border bg-surface p-5 text-sm text-text-muted shadow-card" data-testid="purchase-totals-empty">
              {t('purchase:totals.empty')}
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
<Button type="button" variant={postAllowed || submitAllowed || issueAllowed ? 'outline' : 'primary'} loading={busy} onClick={() => void saveDraft()}>
                  {reviewer ? t('purchase:entry.saveCorrection') : t('purchase:entry.saveDraft')}
                </Button>
</SaveTip>
              ) : null}
              {submitAllowed ? (
                <SaveTip action="submit">
<Button type="button" variant={postAllowed || issueAllowed ? 'outline' : 'primary'} loading={busy} onClick={() => void saveAndSubmit()}>
                  {submissionRequired ? t('purchase:entry.submitForReview') : t('purchase:entry.saveAndSubmit')}
                </Button>
</SaveTip>
              ) : null}
              {issueAllowed ? (
                <Button type="button" loading={busy} onClick={() => void saveAndIssue()}>
                  {t('purchase:order.entry.saveAndIssue')}
                </Button>
              ) : null}
              {postAllowed ? (
                <SaveTip action="post">
<Button type="button" loading={busy} onClick={() => void saveAndPost()}>
                  {t('purchase:entry.saveAndPost')}
                </Button>
</SaveTip>
              ) : null}
            </>
          }
        />
      </div>

      <PurchaseEntryShortcutSheet open={helpOpen} onOpenChange={setHelpOpen} />

      <Dialog open={newSupplierOpen} onOpenChange={setNewSupplierOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto pb-0">
          <DialogHeader>
            <DialogTitle>{t('purchase:entry.newSupplier')}</DialogTitle>
            <DialogDescription>{t('purchase:entry.newSupplierBody')}</DialogDescription>
          </DialogHeader>
          <PartyForm
            mode="create"
            defaultPartyType="supplier"
            onSaved={(party) => {
              setNewSupplierOpen(false);
              pickSupplier({
                id: party.id,
                name: party.name,
                gstin: party.gstin,
                stateCode: party.stateCode,
                creditDays: party.creditDays,
              });
            }}
            onCancel={() => setNewSupplierOpen(false)}
          />
        </DialogContent>
      </Dialog>

      {postTarget ? (
        <PostPurchaseDocumentDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              const saved = postTarget;
              setPostTarget(null);
              // Closed without posting: the draft is saved; take the user to it.
              if (!dialogFinished.current) onDone(saved.document, 'draft', { warnings: saved.warnings });
            }
          }}
          doc={postTarget.document}
          warnings={postTarget.warnings}
          onConfirm={confirmPost}
          onSubmitInstead={submitInstead}
        />
      ) : null}
      {issueTarget ? (
        <IssuePurchaseOrderDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              const saved = issueTarget;
              setIssueTarget(null);
              // Closed without issuing: the draft is saved; take the user to it.
              if (!dialogFinished.current) onDone(saved.document, 'draft', { warnings: saved.warnings });
            }
          }}
          doc={issueTarget.document}
          warnings={issueTarget.warnings}
          onConfirm={confirmIssue}
          onSubmitInstead={submitInstead}
        />
      ) : null}
      {submitTarget ? (
        <SubmitForReviewDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              const target = submitTarget;
              setSubmitTarget(null);
              if (!dialogFinished.current) onDone(target.saved.document, 'draft', { warnings: target.saved.warnings });
            }
          }}
          reviewer={submitTarget.reviewer}
          onConfirm={() => submitSaved(submitTarget.saved, submitTarget.reviewer)}
        />
      ) : null}
    </>
  );
}

/** The remaining quantity the server warned about for a converted line (`PURCHASE_CONVERSION_EXCEEDS_REMAINING`), by the line's server number. */
function remainingWarning(doc: PurchaseDocumentDetail, lineNo: number): string | null {
  const issue = doc.issues.warnings.find((w) => w.code === 'PURCHASE_CONVERSION_EXCEEDS_REMAINING' && (w.lineNo === lineNo || w.params?.['lineNo'] === lineNo));
  const remaining = issue?.params?.['remaining'];
  return issue ? String(remaining ?? '0') : null;
}

function Field({ label, error, id, children }: { label: string; error?: string | undefined; id: string; children: ReactNode }) {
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

function RemoveButton({ onClick, label, disabled }: { onClick: () => void; label: string; disabled: boolean }) {
  return (
    <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label={label} disabled={disabled} onClick={onClick} tabIndex={-1}>
      <Trash2 aria-hidden="true" className="h-4 w-4" />
    </Button>
  );
}

export const PurchaseDocumentEntry = withLeaveGuard(PurchaseDocumentEntryForm);
