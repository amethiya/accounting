import { PLACE_OF_SUPPLY_CODES, tdsTaxOn } from '@books/shared';
import type { BarcodeLookup, SalesDiscountKind, SalesDocumentDetail, SalesIssue } from '@books/shared';
import { Keyboard, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';

import { SalesEntryShortcutSheet } from './SalesEntryShortcutSheet.js';
import { askedFor, narrationProps, useEntryRules, useFeatureOn, usePrintAfterSave } from '../../../entities/company-settings/index.js';
import { useGodownOptions } from '../../../entities/godown/index.js';
import { LedgerCombobox } from '../../../entities/ledger/index.js';
import type { LedgerOption } from '../../../entities/ledger/index.js';
import { useFetchReviewStatus, useReviewerName } from '../../../entities/review-item/index.js';
import {
  SalesAgentCombobox,
  SalesCustomerCombobox,
  SalesIssuesBanner,
  SalesItemCombobox,
  SalesTotalsPanel,
  computeLiveTotals,
  isBlankSalesLine,
  linesFromDetail,
  newSalesLine,
  salesItemFills,
  salesItemOption,
  nonBlankRows,
  serverFormErrors,

  useInvalidateSales,
  useSalesDefaults,
  useSalesTaxRates,
  useSalesTcsOptions,
  validateInvoice,
  validateTemplate,
} from '../../../entities/sales-document/index.js';
import type { FormErrors, SalesAgentOption, SalesCustomerOption, SalesItemOption, SalesLineState, SalesSuggestion, SalesTemplateHandle, SalesTemplateSeed } from '../../../entities/sales-document/index.js';
import { QuantityCell, useAvailability } from '../../../entities/stock/index.js';
import { IssueSalesDocumentDialog } from '../../../features/issue-sales-document/index.js';
import { CustomerStandingNote, LastPrice, QuantityTotals } from '../../../features/item-prices/index.js';
import { LineUnitFields } from '../../../features/line-units/index.js';
import { LotPicker } from '../../../features/pick-lots/index.js';
import { PostSalesDocumentDialog, usePostSalesDocument } from '../../../features/post-sales-document/index.js';
import { ScanBox } from '../../../features/scan-barcode/index.js';
import { SubmitForReviewDialog, useSubmitForReview } from '../../../features/submit-for-review/index.js';
import { PartyForm } from '../../../features/upsert-party/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { createSalesDocument, issueSalesDocument, updateSalesDocument } from '../../../shared/api/sales.js';
import type { SalesSegmentType, SalesWrite } from '../../../shared/api/sales.js';
import { fetchSalesPdf } from '../../../shared/api/salesPdf.js';
import { useKeyboardShortcuts } from '../../../shared/hooks/useKeyboardShortcuts.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { stateName, translateApiError, useFieldErrorText, useSalesTranslation } from '../../../shared/i18n/index.js';
import { addDaysIso, todayIso } from '../../../shared/lib/dates.js';
import { attemptKeys } from '../../../shared/lib/idempotency.js';
import { OWN_UNIT, stockQuantityText, withQuantity, withScanned } from '../../../shared/lib/lineUnits.js';
import { compareMoney, formatMoney, formatPercent, formatQuantity, sumMoney } from '../../../shared/lib/money.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import {
  Alert,
  Button,
  DecimalField,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  FormActions,
  Input,
  SectionCard,
  Select,
  Textarea,
  toast, SaveTip } from '../../../shared/ui/index.js';
import { withLeaveGuard } from '../../../shared/ui/leaveGuard.js';

export type SalesEntryOutcome = 'draft' | 'edited' | 'posted' | 'issued' | 'submitted';

export interface SalesEntryExtra {
  warnings?: SalesIssue[] | undefined;
  reviewer?: string | undefined;
  number?: string | null | undefined;
  submitError?: string | undefined;
}

export interface SalesDocumentEntryProps {
  /** The document type the entry works on: invoices by default; quotations, orders and challans (T-1312) change the header fields and the actions; credit notes extend it later (T-1313). */
  type?: SalesSegmentType | undefined;
  /**
   * `create` / `edit`: the author's form with Save draft, Save & submit and Save & post as the permissions allow.
   * `reviewer`: the review screen's "Correct before approving": Save only, against the client's company.
   * `template`: a form without its own save actions, for a host that saves it elsewhere (recurring templates, T-1313).
   */
  mode: 'create' | 'edit' | 'reviewer' | 'template';
  /** The client the document belongs to (reviewer mode only). Never typed in: it comes from the review item. */
  companyId?: string | undefined;
  /** False when the document already has a review item or direct posting is not allowed: Save draft only. Defaults to true. */
  directActionsAllowed?: boolean | undefined;
  doc?: SalesDocumentDetail | undefined;
  /** `create`: values to start from, such as what AI help understood from a sentence. The person checks and saves them. */
  suggestion?: SalesSuggestion | undefined;
  /** `template` mode: the saved template's values to start from (a recurring profile being edited). */
  templateSeed?: SalesTemplateSeed | undefined;
  /** `template` mode: filled with the functions the host calls to read the template and show server problems. */
  templateHandle?: { current: SalesTemplateHandle | null } | undefined;
  /** `template` mode: show the form read-only (an ended profile, or a viewer who may not edit). */
  templateReadOnly?: boolean | undefined;
  /** Extra header fields for a document type (T-1312, T-1313): rendered in the header grid. */
  headerExtra?: ReactNode;
  onDone: (doc: SalesDocumentDetail, outcome: SalesEntryOutcome, extra?: SalesEntryExtra) => void;
  onCancel: () => void;
  /** After a version conflict: the page reloads the document and rebuilds the form. */
  onReload?: (() => void) | undefined;
}

const COLUMNS = 'lg:grid-cols-[1.75rem_minmax(11rem,2.4fr)_5.5rem_6.5rem_9rem_7rem_minmax(8rem,1.2fr)_2rem]';
const CELL_ORDER = ['item', 'quantity', 'rate', 'discount'] as const;
const cellId = (baseId: string, row: number, col: string): string => `${baseId}-r${row}-${col}`;
const validQty = (v: string): boolean => /^\d+(\.\d+)?$/.test(v.trim());
const CELL = 'h-8 py-1 text-sm';

/**
 * Keyboard-first GST invoice entry (T-1311 D4, D5, D6). Header: customer, date, due date (prefilled from the customer's
 * credit days or the company's terms), place of supply (prefilled from the customer, with an inter-state hint), and a
 * "More" section. Line grid: item, quantity, rate, discount (% or amount), GST rate, with taxable, tax and total per
 * line computed live by the shared `computeSalesTax`. Totals panel: taxable, CGST and SGST (UTGST where it applies) or
 * IGST, cess, round-off and the grand total. After a save the server's stored figures replace the live ones (the server
 * wins). Actions follow the permissions and the review state: Save draft, Save & submit, Save & post (after a
 * confirmation that lists what will hit the books). Enter moves along the row and adds a line at the end, Ctrl/Cmd+Enter
 * saves the draft, Alt+Backspace removes the line, `?` opens the key list.
 */
function SalesDocumentEntryForm({
  type = 'sales_invoice',
  mode,
  companyId,
  doc,
  suggestion,
  templateSeed,
  templateHandle,
  templateReadOnly = false,
  directActionsAllowed = true,
  headerExtra,
  onDone,
  onCancel,
  onReload,
}: SalesDocumentEntryProps) {
  const reviewer = mode === 'reviewer';
  const template = mode === 'template';
  const { t } = useSalesTranslation();
  const fieldError = useFieldErrorText();
  const baseId = useId();
  const canCreate = usePermission('sales.create');
  const canEdit = usePermission('sales.edit');
  const canApprove = usePermission('sales.approve');
  const canSeeLedgers = usePermission('accounting.view');
  const canAddCustomer = usePermission('masters.create');
  const canSeeStock = usePermission('inventory.view');
  const editing = mode === 'edit' || reviewer;
  const invoice = type === 'sales_invoice';
  /** A quotation and a proforma say until when their prices hold. */
  const dated = type === 'quotation' || type === 'proforma_invoice';
  const challan = type === 'delivery_challan';
  const orderType = invoice ? null : type;
  /** Invoices and challans move stock (hints, godowns); quotations and orders reserve nothing (T-1304 D4). */
  const stockType = invoice || challan;
  // Who may post or issue directly: invoices and challans need `sales.approve`; the others `sales.create` (Q-SAL-13/14 A).
  const issueKey = invoice || challan ? canApprove : canCreate;
  const draftAllowed = template ? false : reviewer ? true : mode === 'create' ? canCreate : canEdit;
  const postAllowed = !reviewer && !template && draftAllowed && directActionsAllowed && issueKey;
  const submitAllowed = !reviewer && !template && draftAllowed && directActionsAllowed && canCreate;

  const rules = useEntryRules(type, !reviewer);
  const printAfterSave = usePrintAfterSave(type, 'sales.print', !reviewer);
  const defaultsQuery = useSalesDefaults(companyId);
  const defaults = defaultsQuery.data;
  const taxRatesQuery = useSalesTaxRates(companyId);
  const taxRates = useMemo(() => taxRatesQuery.data ?? [], [taxRatesQuery.data]);
  const multiGodown = defaults?.multiGodown === true && stockType;
  const inventoryOn = defaults?.inventoryEnabled === true;
  const godowns = useGodownOptions(multiGodown, companyId);
  const godownOptions = useMemo(() => (godowns.data?.data ?? []).map((g) => ({ value: g.id, label: g.name })), [godowns.data]);
  const inherit = '__inherit__';
  /** A recurring template carries no agent. A document that already names one shows it even after the feature is switched off. */
  const showAgent = !template && (defaults?.features.salesAgents === true || Boolean(doc?.agent));

  // ------------------------------------------------------------------ form state
  const [customer, setCustomer] = useState<SalesCustomerOption | null>(
    doc ? { id: doc.customer.id, name: doc.customer.name, gstin: doc.customerSnapshot.gstin, stateCode: doc.customerSnapshot.stateCode, creditDays: null } : (templateSeed?.customer ?? suggestion?.customer ?? null),
  );
  const [date, setDate] = useState(doc?.date ?? (suggestion?.date || todayIso()));
  const [dueDate, setDueDate] = useState(doc?.dueDate ?? '');
  const [validUntil, setValidUntil] = useState(doc?.validUntil ?? '');
  const [dueTouched, setDueTouched] = useState(Boolean(doc?.dueDate));
  const [placeOfSupply, setPlaceOfSupply] = useState(doc?.placeOfSupply ?? templateSeed?.placeOfSupply ?? suggestion?.customer?.stateCode ?? '');
  const [posTouched, setPosTouched] = useState(Boolean(doc ?? templateSeed));
  const [pricesIncludeTax, setPricesIncludeTax] = useState(doc?.pricesIncludeTax ?? templateSeed?.pricesIncludeTax ?? suggestion?.pricesIncludeTax ?? false);
  const [includeTouched, setIncludeTouched] = useState(Boolean(doc ?? templateSeed ?? suggestion));
  const [shipName, setShipName] = useState(doc?.shipTo?.name ?? templateSeed?.shipName ?? '');
  const [shipAddress, setShipAddress] = useState(doc?.shipTo?.address ?? templateSeed?.shipAddress ?? '');
  const [shipState, setShipState] = useState(doc?.shipTo?.stateCode ?? templateSeed?.shipState ?? '');
  const [customerReference, setCustomerReference] = useState(doc?.customerReference ?? templateSeed?.customerReference ?? '');
  const [customerReferenceDate, setCustomerReferenceDate] = useState(doc?.customerReferenceDate ?? '');
  const [notes, setNotes] = useState(doc?.notes ?? templateSeed?.notes ?? '');
  const [terms, setTerms] = useState(doc?.terms ?? templateSeed?.terms ?? '');
  const [salesLedger, setSalesLedger] = useState<LedgerOption | null>(
    doc?.salesLedger ? { id: doc.salesLedger.id, name: doc.salesLedger.name, groupName: '' } : templateSeed?.salesLedger ? { ...templateSeed.salesLedger, groupName: '' } : null,
  );
  const [godownId, setGodownId] = useState(doc?.godown?.id ?? templateSeed?.godownId ?? '');
  const [agent, setAgent] = useState<SalesAgentOption | null>(doc?.agent ?? null);
  const [tcsSectionCode, setTcsSectionCode] = useState(doc?.tcs?.sectionCode ?? '');
  const [dueDays, setDueDays] = useState(templateSeed?.dueDays ?? '');
  const [moreOpen, setMoreOpen] = useState(false);
  const [lines, setLines] = useState<SalesLineState[]>(() => (doc ? linesFromDetail(doc) : templateSeed && templateSeed.lines.length > 0 ? templateSeed.lines : suggestion && suggestion.lines.length > 0 ? suggestion.lines : [newSalesLine()]));
  const [errors, setErrors] = useState<FormErrors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const version = useRef(doc?.version ?? 0);
  const [keys] = useState(attemptKeys);
  const focusAfter = useRef<{ row: number; col: string } | null>(null);

  // The company's defaults arrive after first render: fill what the user has not decided yet.
  useEffect(() => {
    if (!defaults || doc) return;
    if (!includeTouched) setPricesIncludeTax(defaults.pricesIncludeTax);
  }, [defaults, doc, includeTouched]);
  useEffect(() => {
    if (dueTouched || doc || !invoice || template) return;
    const days = customer?.creditDays ?? defaults?.defaultPaymentTermsDays;
    if (days !== undefined && date) setDueDate(addDaysIso(date, days));
  }, [date, customer, defaults, dueTouched, doc, invoice, template]);
  // A new invoice with nothing chosen yet defaults the place of supply to the company's own state.
  useEffect(() => {
    if (!posTouched && !customer && !doc && !templateSeed && defaults?.supplier.stateCode && placeOfSupply === '') setPlaceOfSupply(defaults.supplier.stateCode);
  }, [defaults, posTouched, customer, doc, templateSeed, placeOfSupply]);

  const pickCustomer = (next: SalesCustomerOption | null) => {
    setCustomer(next);
    setErrors((e) => ({ ...e, customerId: '' }));
    if (next && !posTouched) setPlaceOfSupply(next.stateCode);
  };

  const invalidate = useInvalidateSales(companyId);
  const post = usePostSalesDocument();
  const submitMutation = useSubmitForReview();
  const fetchStatus = useFetchReviewStatus();
  const reviewerName = useReviewerName();
  const [postTarget, setPostTarget] = useState<SalesWrite | null>(null);
  const [submitTarget, setSubmitTarget] = useState<{ saved: SalesWrite; reviewer: string } | null>(null);
  const dialogFinished = useRef(false);

  const offersOn = useFeatureOn('free_quantity');

  // ------------------------------------------------------------------ lines
  const setLine = (row: number, patch: Partial<SalesLineState>) => setLines((prev) => prev.map((l, i) => (i === row ? { ...l, ...patch } : l)));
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
    setLines((prev) => [...prev, newSalesLine()]);
    focusAfter.current = { row: lines.length, col: 'item' };
  };
  useEffect(() => {
    const target = focusAfter.current;
    if (target && lines.length > target.row) {
      focusAfter.current = null;
      focusCell(target.row, target.col);
    }
  }, [lines.length, focusCell]);
  const removeLine = (row: number) => setLines((prev) => (prev.length <= 1 ? [newSalesLine()] : prev.filter((_, i) => i !== row)));

  const pickItem = (row: number, item: SalesItemOption | null) => {
    setErrors((e) => ({ ...e, [`lines.${row}.itemId`]: '', [`lines.${row}.taxRateId`]: '' }));
    if (!item) {
      setLine(row, { item: null, lots: [] });
      return;
    }
    // The item fills what it knows: HSN/SAC, GST rate, its description and (where the caller may see rates) its rate.
    // On a line that AI help read from a paper, the paper's rate and GST stay.
    const read = lines[row]?.readAs ? lines[row] : undefined;
    const fills = salesItemFills(item);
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
    const item = salesItemOption(found.item);
    setLines((prev) => withScanned(prev, found, () => ({ ...newSalesLine(), ...salesItemFills(item) }), isBlankSalesLine, offersOn));
  };

  // ------------------------------------------------------------------ live totals and availability
  const supplierState = defaults?.supplier.stateCode ?? doc?.supplier.stateCode ?? null;
  const live = useMemo(
    () =>
      computeLiveTotals({
        lines,
        taxRates,
        supplierStateCode: supplierState,
        placeOfSupply,
        pricesIncludeTax,
        roundOff: defaults?.roundOff.enabled ?? true,
      }),
    [lines, taxRates, supplierState, placeOfSupply, pricesIncludeTax, defaults?.roundOff.enabled],
  );
  // T-6707: TCS goes on top of the bill with its GST. The server works it out again when the invoice is saved.
  const tcsOptions = useSalesTcsOptions(invoice && !template ? customer?.id : undefined, date, companyId).data?.items ?? [];
  const usualTcs = tcsOptions.some((o) => o.usual);
  // A customer who usually pays TCS: open the section, so the choice is not missed.
  useEffect(() => {
    if (usualTcs) setMoreOpen(true);
  }, [usualTcs]);
  const tcsOption = tcsOptions.find((o) => o.code === tcsSectionCode);
  const liveTcs = live && tcsOption ? { rate: tcsOption.rate, amount: tdsTaxOn(live.result.totals.grandTotal, tcsOption.rate) } : null;
  const regime = live?.result.regime ?? (placeOfSupply && supplierState && placeOfSupply === supplierState ? 'intra' : 'inter');
  const interState = Boolean(placeOfSupply && supplierState && regime === 'inter');

  const headerGodown = godownId || defaults?.defaultGodown?.id || '';
  const lineGodown = (l: SalesLineState): string => (multiGodown ? l.godownId || headerGodown : '');
  const stockHints = stockType && inventoryOn && (canSeeStock || companyId !== undefined);
  const { availableOf } = useAvailability({
    asOf: date,
    groups: stockHints ? lines.flatMap((l) => (l.item && l.item.itemType === 'goods' ? [{ godownId: lineGodown(l), itemIds: [l.item.id] }] : [])) : [],
    companyId,
  });

  // ------------------------------------------------------------------ save
  const buildDraft = () => ({
    type,
    validUntil,
    customerId: customer?.id ?? null,
    date,
    dueDate,
    placeOfSupply,
    pricesIncludeTax,
    shipName,
    shipAddress,
    shipState,
    customerReference,
    customerReferenceDate,
    notes,
    terms,
    salesLedgerId: invoice && canSeeLedgers ? (salesLedger?.id ?? null) : null,
    godownId,
    multiGodown,
    ...(showAgent ? { agent } : {}),
    tcsSectionCode: customer ? tcsSectionCode : '',
    lines,
  });

  function showServerError(error: unknown) {
    if (error instanceof ApiError) {
      const mapped = serverFormErrors(error.fieldIssues, error.reason, error.params, nonBlankRows(lines));
      if (Object.keys(mapped).length > 0) setErrors((prev) => ({ ...prev, ...mapped }));
      if (error.status === 409 && (error.reason === 'SALES_VERSION_CONFLICT' || error.reason === 'REVIEW_DOCUMENT_LOCKED')) setStale(true);
      if (error.reason === 'SALES_CUSTOMER_INVALID') setErrors((prev) => ({ ...prev, customerId: 'INVALID' }));
    }
    setBanner(translateApiError(error));
  }

  /** `template` mode: the host reads the template (with the form's own checks) and hands server problems back. */
  if (templateHandle) {
    templateHandle.current = {
      build: () => {
        setBanner(null);
        if (!placeOfSupply) {
          setErrors({ placeOfSupply: 'REQUIRED' });
          setBanner(t('sales:entry.fixErrors'));
          return null;
        }
        const { type: _type, date: _date, dueDate: _due, customerReferenceDate: _refDate, validUntil: _valid, ...draft } = buildDraft();
        void [_type, _date, _due, _refDate, _valid];
        const built = validateTemplate({ ...draft, dueDays });
        setErrors(built.errors);
        if (!built.template) setBanner(t('sales:entry.fixErrors'));
        return built.template;
      },
      showServerError,
    };
  }

  async function save(): Promise<SalesWrite | null> {
    setBanner(null);
    setStale(false);
    if (!placeOfSupply) {
      setErrors({ placeOfSupply: 'REQUIRED' });
      setBanner(t('sales:entry.fixErrors'));
      return null;
    }
    const built = validateInvoice(buildDraft());
    setErrors(built.errors);
    if (built.errors['agentCommissionPercent']) setMoreOpen(true);
    if (!built.body) {
      setBanner(t('sales:entry.fixErrors'));
      return null;
    }
    setBusy(true);
    try {
      const saved =
        !editing || !doc
          ? await createSalesDocument(type, built.body, keys.keyFor(built.body))
          : await updateSalesDocument(type, doc.id, built.body, version.current, companyId);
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
    const saved = await save();
    if (saved) onDone(saved.document, reviewer || editing ? 'edited' : 'draft', { warnings: saved.warnings });
  }

  /** Saves the draft, then the post confirmation shows the server's warnings and the voucher lines for exactly what was saved. */
  async function saveAndPost() {
    if (!postAllowed || busy) return;
    const saved = await save();
    if (!saved) return;
    dialogFinished.current = false;
    setPostTarget(saved);
  }

  const printIfAsked = (id: string) => printAfterSave(() => fetchSalesPdf(type, id, { copy: 'original' }));

  async function confirmPost() {
    if (!postTarget) return;
    const result = await post.mutateAsync({ id: postTarget.document.id, expectedVersion: postTarget.document.version });
    dialogFinished.current = true;
    toast({ tone: 'success', title: t('sales:toast.posted', { number: result.document.number ?? '' }) });
    printIfAsked(result.document.id);
    onDone(result.document, 'posted', { warnings: result.warnings });
  }

  async function confirmIssue() {
    if (!postTarget || !orderType) return;
    const result = await issueSalesDocument(orderType, postTarget.document.id, postTarget.document.version);
    void invalidate();
    dialogFinished.current = true;
    toast({ tone: 'success', title: t(`sales:toast.issued.${orderType}`, { number: result.document.number ?? '' }) });
    printIfAsked(result.document.id);
    onDone(result.document, 'issued', { warnings: result.warnings });
  }

  async function submitSaved(saved: SalesWrite, who: string) {
    dialogFinished.current = true;
    try {
      const response = await submitMutation.mutateAsync({ documentType: type, documentId: saved.document.id, documentVersion: saved.document.version });
      const number = response.item.documentNumber ?? saved.document.number;
      toast({ tone: 'success', title: number ? t('sales:toast.submittedNumbered', { number, reviewer: who }) : t('sales:toast.submitted', { reviewer: who }) });
      onDone(saved.document, 'submitted', { reviewer: who, number });
    } catch (error) {
      // The draft stays; the document page shows it with the reason and the Submit button.
      onDone(saved.document, 'draft', { warnings: saved.warnings, submitError: translateApiError(error) });
    }
  }

  /** Review turned out to be on when posting: submit the saved draft instead. */
  async function submitInstead() {
    if (!postTarget) return;
    const status = await fetchStatus(type, postTarget.document.id);
    await submitSaved(postTarget, reviewerName.ofStatus(status));
  }

  async function saveAndSubmit() {
    if (!submitAllowed || busy) return;
    const saved = await save();
    if (!saved) return;
    try {
      const status = await fetchStatus(type, saved.document.id);
      if (!status.capabilities.canSubmit) {
        onDone(saved.document, 'draft', { warnings: saved.warnings });
        return;
      }
      dialogFinished.current = false;
      setSubmitTarget({ saved, reviewer: reviewerName.ofStatus(status) });
    } catch (error) {
      onDone(saved.document, 'draft', { warnings: saved.warnings, submitError: translateApiError(error) });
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
    if (target.tagName !== 'INPUT' || target.getAttribute('role') === 'combobox') return;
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
  const disabled = busy || (template ? templateReadOnly : !draftAllowed);
  const posOptions = useMemo(() => PLACE_OF_SUPPLY_CODES.map((code) => ({ value: code, label: `${stateName(t, code)} (${code})` })), [t]);
  const stateOptions = useMemo(() => [{ value: '', label: '—' }, ...posOptions], [posOptions]);
  const rateOptionsFor = (current: string) => {
    const active = taxRates.filter((r) => r.status === 'active').map((r) => ({ value: r.id, label: r.name }));
    if (current && !active.some((o) => o.value === current)) {
      const known = taxRates.find((r) => r.id === current);
      if (known) active.push({ value: known.id, label: known.name });
    }
    return active;
  };
  const discountKinds: Array<{ value: SalesDiscountKind; label: string }> = [
    { value: 'percent', label: t('sales:entry.grid.discountPercent') },
    { value: 'amount', label: t('sales:entry.grid.discountAmount') },
  ];
  const issueNames = {
    item: (id: string) => lines.find((l) => l.item?.id === id)?.item?.name,
    godown: (id: string) => godownOptions.find((g) => g.value === id)?.label,
  };
  const serverTotals = doc?.totals;

  return (
    <>
      <div className="flex flex-col gap-6" onKeyDown={onFormKeyDown}>
        {banner ? (
          <Alert
            tone="danger"
            title={banner}
            description={
              stale && onReload ? (
                <Button type="button" variant="outline" size="sm" onClick={onReload}>
                  {t('sales:entry.reload')}
                </Button>
              ) : undefined
            }
          />
        ) : null}
        {defaults && !defaults.supplier.stateCode ? <Alert tone="warning" title={t('sales:entry.noCompanyState')} /> : null}
        {doc ? <SalesIssuesBanner blocking={doc.issues.blocking} warnings={doc.issues.warnings} names={issueNames} /> : null}

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start xl:group-data-[paper-beside=true]/shell:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-6">
        <SectionCard title={t('sales:entry.section.party')}>
        <div
          className={`grid gap-4 md:grid-cols-2 ${
            type === 'sales_order'
              ? '2xl:grid-cols-[minmax(14rem,2fr)_10rem_minmax(12rem,1.4fr)]'
              : '2xl:grid-cols-[minmax(14rem,2fr)_10rem_10rem_minmax(12rem,1.4fr)]'
          }`}
        >
          <Field label={t('sales:entry.customer')} error={fieldError(errors['customerId'])} id={`${baseId}-customer`}>
            <SalesCustomerCombobox
              id={`${baseId}-customer`}
              value={customer}
              onChange={pickCustomer}
              {...(companyId ? { companyId } : {})}
              autoSelect
              disabled={disabled}
              aria-invalid={Boolean(errors['customerId'])}
            />
            {customer ? (
              <span className="text-xs text-text-muted">{[customer.gstin, stateName(t, customer.stateCode)].filter(Boolean).join(' · ')}</span>
            ) : null}
            {customer && !template && doc?.status !== 'posted' ? <CustomerStandingNote customerId={customer.id} companyId={companyId} /> : null}
            {canAddCustomer && !reviewer && !template ? (
              <button
                type="button"
                onClick={() => setNewCustomerOpen(true)}
                className="self-start rounded-sm text-xs font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t('sales:entry.newCustomer')}
              </button>
            ) : null}
          </Field>
          {template ? null : (
            <Field label={t(`sales:entry.dateOf.${type}`)} error={fieldError(errors['date'])} id={`${baseId}-date`}>
              <Input id={`${baseId}-date`} type="date" value={date} disabled={disabled} onChange={(e) => setDate(e.target.value)} aria-invalid={Boolean(errors['date'])} />
            </Field>
          )}
          {template ? (
            <Field label={t('sales:entry.dueDays')} error={fieldError(errors['dueDays'])} id={`${baseId}-duedays`}>
              <Input
                id={`${baseId}-duedays`}
                inputMode="numeric"
                value={dueDays}
                maxLength={3}
                autoComplete="off"
                placeholder={t('sales:entry.dueDaysPlaceholder')}
                onChange={(e) => setDueDays(e.target.value.replace(/\D/g, ''))}
                aria-invalid={Boolean(errors['dueDays'])}
              />
            </Field>
          ) : invoice ? (
            <Field label={t('sales:entry.dueDate')} error={fieldError(errors['dueDate'])} id={`${baseId}-due`}>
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
          ) : null}
          {dated ? (
            <Field label={t('sales:entry.validUntil')} error={fieldError(errors['validUntil'])} id={`${baseId}-valid`}>
              <Input
                id={`${baseId}-valid`}
                type="date"
                value={validUntil}
                min={date}
                disabled={disabled}
                onChange={(e) => setValidUntil(e.target.value)}
                aria-invalid={Boolean(errors['validUntil'])}
              />
            </Field>
          ) : null}
          <Field label={t('sales:entry.placeOfSupply')} error={fieldError(errors['placeOfSupply'])} id={`${baseId}-pos`}>
            <Select
              id={`${baseId}-pos`}
              options={posOptions}
              {...withDefined('value', placeOfSupply || undefined)}
              placeholder={t('sales:entry.pickState')}
              disabled={disabled}
              onValueChange={(v) => {
                setPosTouched(true);
                setPlaceOfSupply(v);
              }}
              aria-invalid={Boolean(errors['placeOfSupply'])}
            />
            {interState ? (
              <span className="text-xs font-medium text-info" data-testid="inter-state-hint">
                {t('sales:entry.interState')}
              </span>
            ) : placeOfSupply && supplierState ? (
              <span className="text-xs text-text-muted">{t('sales:entry.intraState')}</span>
            ) : null}
          </Field>
          {challan && multiGodown ? (
            <Field label={t('sales:entry.dispatchGodown')} id={`${baseId}-godown`}>
              <Select
                id={`${baseId}-godown`}
                options={godownOptions}
                {...withDefined('value', godownId || undefined)}
                placeholder={defaults?.defaultGodown?.name ?? t('sales:entry.pickGodown')}
                disabled={disabled}
                onValueChange={setGodownId}
              />
            </Field>
          ) : null}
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
            {t('sales:entry.more')}
            <span aria-hidden="true" className="text-text-muted">
              {moreOpen ? '−' : '+'}
            </span>
          </button>
          <div id={`${baseId}-more`} className={moreOpen ? "grid gap-3 border-t border-border p-4 md:grid-cols-2" : "hidden"}>
            <Field label={t('sales:entry.shipName')} id={`${baseId}-shipname`}>
              <Input id={`${baseId}-shipname`} value={shipName} maxLength={200} disabled={disabled} autoComplete="off" onChange={(e) => setShipName(e.target.value)} />
            </Field>
            <Field label={t('sales:entry.shipState')} id={`${baseId}-shipstate`}>
              <Select id={`${baseId}-shipstate`} options={stateOptions} value={shipState} disabled={disabled} onValueChange={setShipState} />
            </Field>
            <Field label={t('sales:entry.shipAddress')} id={`${baseId}-shipaddr`}>
              <Textarea id={`${baseId}-shipaddr`} value={shipAddress} maxLength={500} rows={2} disabled={disabled} onChange={(e) => setShipAddress(e.target.value)} />
            </Field>
            <div className="flex flex-col gap-3">
              <Field label={askedFor(t('sales:entry.customerReference'), rules.referenceRequired)} id={`${baseId}-custref`}>
                <Input id={`${baseId}-custref`} value={customerReference} maxLength={60} disabled={disabled} autoComplete="off" onChange={(e) => setCustomerReference(e.target.value)} />
              </Field>
              <Field label={t('sales:entry.customerReferenceDate')} id={`${baseId}-custrefdate`}>
                <Input id={`${baseId}-custrefdate`} type="date" value={customerReferenceDate} disabled={disabled} onChange={(e) => setCustomerReferenceDate(e.target.value)} />
              </Field>
            </div>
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
              {t('sales:entry.pricesIncludeTax')}
            </label>
            {invoice && canSeeLedgers ? (
              <Field label={t('sales:entry.salesLedger')} id={`${baseId}-ledger`}>
                <LedgerCombobox
                  id={`${baseId}-ledger`}
                  value={salesLedger}
                  onChange={setSalesLedger}
                  {...(companyId ? { companyId } : {})}
                  clearable
                  disabled={disabled}
                  placeholder={defaults?.salesLedger?.name ?? t('sales:entry.salesLedgerDefault')}
                />
              </Field>
            ) : null}
            {tcsOptions.length > 0 ? (
              <Field label={t('sales:tcs.field')} error={fieldError(errors['tcsSectionCode'])} id={`${baseId}-tcs`}>
                <Select
                  id={`${baseId}-tcs`}
                  options={[
                    { value: '', label: t('sales:tcs.none') },
                    ...tcsOptions.map((o) => ({ value: o.code, label: t(o.usual ? 'sales:tcs.optionUsual' : 'sales:tcs.option', { name: o.name, rate: formatPercent(o.rate) }) })),
                  ]}
                  value={tcsSectionCode}
                  disabled={disabled}
                  onValueChange={setTcsSectionCode}
                />
                <span className="text-xs text-text-muted">{t(tcsOption?.noPan ? 'sales:tcs.noPan' : 'sales:tcs.hint')}</span>
              </Field>
            ) : null}
            {showAgent ? (
              <div className="grid grid-cols-[minmax(0,1fr)_8rem] gap-3">
                <Field label={t('sales:agent.field')} error={fieldError(errors['agentId'])} id={`${baseId}-agent`}>
                  <SalesAgentCombobox id={`${baseId}-agent`} value={agent} onChange={setAgent} companyId={companyId} disabled={disabled} />
                </Field>
                {agent ? (
                  <Field label={t('sales:agent.commission')} error={fieldError(errors['agentCommissionPercent'])} id={`${baseId}-commission`}>
                    <Input
                      id={`${baseId}-commission`}
                      inputMode="decimal"
                      value={agent.commissionPercent}
                      maxLength={8}
                      disabled={disabled}
                      autoComplete="off"
                      className="text-right"
                      onChange={(e) => setAgent({ ...agent, commissionPercent: e.target.value })}
                      aria-invalid={Boolean(errors['agentCommissionPercent'])}
                    />
                  </Field>
                ) : null}
              </div>
            ) : null}
            {multiGodown && invoice ? (
              <Field label={t('sales:entry.godown')} id={`${baseId}-godown`}>
                <Select
                  id={`${baseId}-godown`}
                  options={godownOptions}
                  {...withDefined('value', godownId || undefined)}
                  placeholder={defaults?.defaultGodown?.name ?? t('sales:entry.pickGodown')}
                  disabled={disabled}
                  onValueChange={setGodownId}
                />
              </Field>
            ) : null}
          </div>
        </div>

        <SectionCard title={t('sales:entry.section.items')} className="overflow-hidden" bodyClassName="p-0">
          {companyId ? null : <ScanBox onFound={addScanned} disabled={disabled} className="border-b border-border p-3" />}
          <div className="overflow-x-auto">
          <div role="table" aria-label={t(`sales:entry.grid.labelOf.${type}`)} className="flex flex-col lg:min-w-[60rem]" onKeyDown={onGridKeyDown}>
            <div role="row" className={`hidden gap-2 rounded-t-md bg-header px-3 py-2 text-sm font-semibold text-header-foreground lg:grid ${COLUMNS}`}>
              <span role="columnheader" className="text-center">
                {t('sales:entry.grid.number')}
              </span>
              <span role="columnheader">{t('sales:entry.grid.item')}</span>
              <span role="columnheader" className="text-right">
                {t('sales:entry.grid.quantity')}
              </span>
              <span role="columnheader" className="text-right">
                {t('sales:entry.grid.rate')}
              </span>
              <span role="columnheader">{t('sales:entry.grid.discount')}</span>
              <span role="columnheader">{t('sales:entry.grid.gst')}</span>
              <span role="columnheader" className="text-right">
                {t('sales:entry.grid.amount')}
              </span>
              <span role="columnheader">
                <span className="sr-only">{t('sales:entry.grid.actions')}</span>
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
              const showAvailable = stockHints && line.item?.itemType === 'goods';
              const available = line.item && showAvailable ? availableOf(lineGodown(line), line.item.id) : undefined;
              const short = available !== undefined && validQty(line.quantity) && compareMoney(stockQuantityText(line), available) === 1;
              const overRemaining = doc && line.serverLineNo > 0 ? remainingWarning(doc, line.serverLineNo) : null;
              const rowTax = result ? sumMoney([result.cgstAmount, result.sgstAmount, result.igstAmount, result.cessAmount]) : null;
              return (
                <div
                  key={line.key}
                  role="row"
                  data-row={row}
                  className={`grid animate-in grid-cols-2 gap-x-2 gap-y-1.5 border-b border-border px-3 py-2 duration-fast fade-in lg:items-start lg:py-1.5 ${COLUMNS}`}
                >
                  <div className="col-span-2 flex items-center justify-between lg:hidden">
                    <span className="text-xs font-medium text-text-muted">{t('sales:entry.grid.lineN', { n })}</span>
                    <RemoveButton disabled={disabled} onClick={() => removeLine(row)} label={t('sales:entry.grid.removeLine', { n })} />
                  </div>
                  <span role="cell" className="hidden h-8 items-center justify-center text-xs tabular-nums text-text-subtle lg:flex">
                    {n}
                  </span>
                  <div role="cell" className="col-span-2 flex flex-col gap-0.5 lg:col-span-1">
                    <span className="text-xs text-text-muted lg:sr-only">{t('sales:entry.grid.item')}</span>
                    <SalesItemCombobox
                      id={cellId(baseId, row, 'item')}
                      value={line.item}
                      onChange={(item) => pickItem(row, item)}
                      {...(companyId ? { companyId } : {})}
                      inputClassName={CELL}
                      autoSelect
                      openOnFocus={false}
                      disabled={disabled}
                      aria-label={t('sales:entry.grid.itemOf', { n })}
                      aria-invalid={Boolean(itemError)}
                    />
                    {itemError ? <span className="text-xs text-danger">{itemError}</span> : null}
                    {line.readAs ? <span className="break-words text-xs text-text-muted">{t('sales:entry.grid.readAs', { text: line.readAs })}</span> : null}
                    {showAvailable && line.item ? (
                      <span className="text-xs text-text-muted" data-testid={`available-${row}`}>
                        {t('sales:entry.available')} {available !== undefined ? <QuantityCell value={available} unit={line.item.unit} /> : '…'}
                      </span>
                    ) : null}
                  </div>
                  <div role="cell" className="flex flex-col gap-0.5">
                    <span className="text-xs text-text-muted lg:sr-only">{t('sales:entry.grid.quantity')}</span>
                    <DecimalField
                      id={cellId(baseId, row, 'quantity')}
                      value={line.quantity}
                      onChange={(quantity) => setLine(row, withQuantity(line, line.item, quantity, offersOn))}
                      maxDp={4}
                      preview={() => null}
                      disabled={disabled}
                      className={CELL}
                      aria-label={t('sales:entry.grid.quantityOf', { n })}
                      aria-invalid={Boolean(qtyError)}
                    />
                    <LineUnitFields item={line.item} line={line} onChange={(patch) => setLine(row, patch)} n={n} disabled={disabled} unitFixed={line.sourceLineId !== ''} freeError={fieldError(errors[`lines.${row}.freeQuantity`])} />
                    {qtyError ? <span className="text-xs text-danger">{qtyError}</span> : null}
                    {stockType && !template && line.item?.itemType === 'goods' ? (
                      <LotPicker item={line.item} quantity={stockQuantityText(line)} godownId={lineGodown(line)} direction="out" value={line.lots} onChange={(lots) => setLine(row, { lots })} disabled={disabled} companyId={companyId} />
                    ) : null}
                    {line.sourceLabel ? (
                      <span className="text-xs text-text-muted" data-testid={`source-${row}`}>
                        {t('sales:entry.grid.fromSource', { number: line.sourceLabel })}
                      </span>
                    ) : null}
                    {overRemaining ? (
                      <span className="inline-flex items-start gap-1 text-xs text-warning" data-testid={`over-remaining-${row}`}>
                        <TriangleAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        {t('sales:warning.SALES_CONVERSION_EXCEEDS_REMAINING', { lineNo: n, remaining: formatQuantity(overRemaining) })}
                      </span>
                    ) : null}
                    {short ? (
                      <span className="inline-flex items-start gap-1 text-xs text-warning" data-testid={`short-${row}`}>
                        <TriangleAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        {t('sales:entry.moreThanAvailable')}
                      </span>
                    ) : null}
                  </div>
                  <div role="cell" className="flex flex-col gap-0.5">
                    <span className="text-xs text-text-muted lg:sr-only">{t('sales:entry.grid.rate')}</span>
                    <DecimalField
                      id={cellId(baseId, row, 'rate')}
                      value={line.rate}
                      onChange={(rate) => setLine(row, { rate })}
                      maxDp={4}
                      preview={() => null}
                      disabled={disabled}
                      className={CELL}
                      aria-label={t('sales:entry.grid.rateOf', { n })}
                      aria-invalid={Boolean(rateError)}
                    />
                    {rateError ? <span className="text-xs text-danger">{rateError}</span> : null}
                    {line.item && !template ? (
                      <LastPrice
                        side="sales"
                        item={line.item}
                        party={customer}
                        companyId={companyId}
                        pricesIncludeTax={pricesIncludeTax}
                        fill={rules.lastRate && line.serverLineNo === 0 && !line.readAs && !line.sourceLabel}
                        unitFactor={line.unitFactor}
                        onRate={(rate) => setLine(row, { rate })}
                        disabled={disabled}
                      />
                    ) : null}
                  </div>
                  <div role="cell" className="flex flex-col gap-0.5">
                    <span className="text-xs text-text-muted lg:sr-only">{t('sales:entry.grid.discount')}</span>
                    <div className="grid grid-cols-[1fr_3.5rem] gap-1">
                      <DecimalField
                        id={cellId(baseId, row, 'discount')}
                        value={line.discountValue}
                        onChange={(discountValue) => setLine(row, { discountValue })}
                        maxDp={4}
                        preview={() => null}
                        disabled={disabled}
                        className={CELL}
                        aria-label={t('sales:entry.grid.discountOf', { n })}
                        aria-invalid={Boolean(discountError)}
                      />
                      <Select
                        options={discountKinds}
                        value={line.discountKind}
                        disabled={disabled}
                        onValueChange={(k) => setLine(row, { discountKind: k === 'amount' ? 'amount' : 'percent' })}
                        aria-label={t('sales:entry.grid.discountKindOf', { n })}
                        className={`${CELL} px-1.5`}
                      />
                    </div>
                    {discountError ? <span className="text-xs text-danger">{discountError}</span> : null}
                  </div>
                  <div role="cell" className="flex flex-col gap-0.5">
                    <span className="text-xs text-text-muted lg:sr-only">{t('sales:entry.grid.gst')}</span>
                    <Select
                      id={cellId(baseId, row, 'gst')}
                      options={rateOptionsFor(line.taxRateId)}
                      {...withDefined('value', line.taxRateId || undefined)}
                      placeholder={t('sales:entry.grid.pickRate')}
                      disabled={disabled}
                      onValueChange={(taxRateId) => {
                        setErrors((e) => ({ ...e, [`lines.${row}.taxRateId`]: '' }));
                        setLine(row, { taxRateId });
                      }}
                      aria-label={t('sales:entry.grid.gstOf', { n })}
                      aria-invalid={Boolean(gstError)}
                      className={CELL}
                    />
                    {gstError ? (
                      <span className="text-xs text-danger" role="alert">
                        {t('sales:entry.grid.gstRequired')}
                      </span>
                    ) : null}
                  </div>
                  <div role="cell" className="flex flex-col items-end gap-0.5 text-right tabular-nums" data-testid={`line-amount-${row}`}>
                    <span className="text-xs text-text-muted lg:sr-only">{t('sales:entry.grid.amount')}</span>
                    {result && rowTax ? (
                      <>
                        <span className="text-sm font-medium text-text">{formatMoney(result.lineTotal)}</span>
                        <span className="text-xs text-text-muted">
                          {t('sales:entry.grid.taxable')} {formatMoney(result.taxableAmount)}
                        </span>
                        <span className="text-xs text-text-muted">
                          {t('sales:entry.grid.tax')} {formatMoney(rowTax)}
                        </span>
                      </>
                    ) : (
                      <span aria-hidden="true" className="flex h-8 items-center text-text-subtle">
                        —
                      </span>
                    )}
                  </div>
                  <div role="cell" className="hidden lg:flex lg:h-8 lg:items-center">
                    <RemoveButton disabled={disabled} onClick={() => removeLine(row)} label={t('sales:entry.grid.removeLine', { n })} />
                  </div>
                  <div role="cell" className="col-span-2 grid grid-cols-2 gap-2 lg:col-span-6 lg:col-start-2 lg:grid-cols-[minmax(10rem,2fr)_7rem_minmax(8rem,1fr)]">
                    <div className="col-span-2 flex flex-col gap-0.5 lg:col-span-1">
                      <span className="text-xs text-text-muted lg:sr-only">{t('sales:entry.grid.description')}</span>
                      <Input
                        id={cellId(baseId, row, 'description')}
                        value={line.description}
                        maxLength={500}
                        disabled={disabled}
                        autoComplete="off"
                        placeholder={t('sales:entry.grid.description')}
                        onChange={(e) => setLine(row, { description: e.target.value })}
                        aria-label={t('sales:entry.grid.descriptionOf', { n })}
                        className={CELL}
                      />
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <span className="text-xs text-text-muted lg:sr-only">{t('sales:entry.grid.hsn')}</span>
                      <Input
                        id={cellId(baseId, row, 'hsn')}
                        value={line.hsnCode}
                        maxLength={8}
                        inputMode="numeric"
                        disabled={disabled}
                        autoComplete="off"
                        placeholder={t('sales:entry.grid.hsn')}
                        onChange={(e) => setLine(row, { hsnCode: e.target.value.replace(/\D/g, '') })}
                        aria-label={t('sales:entry.grid.hsnOf', { n })}
                        aria-invalid={Boolean(hsnError)}
                        className={CELL}
                      />
                      {hsnError ? <span className="text-xs text-danger">{hsnError}</span> : null}
                    </div>
                    {multiGodown ? (
                      <div className="flex flex-col gap-0.5">
                        <span className="text-xs text-text-muted lg:sr-only">{t('sales:entry.grid.godown')}</span>
                        <Select
                          id={cellId(baseId, row, 'godown')}
                          options={[{ value: inherit, label: invoice ? t('sales:entry.grid.godownInherit') : t('sales:entry.grid.godownInheritDispatch') }, ...godownOptions]}
                          value={line.godownId || inherit}
                          disabled={disabled}
                          onValueChange={(g) => setLine(row, { godownId: g === inherit ? '' : g, lots: [] })}
                          aria-label={t('sales:entry.grid.godownOf', { n })}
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
            <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={addLine}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('sales:entry.addLine')}
            </Button>
            <QuantityTotals lines={lines.map((l) => ({ quantity: l.quantity, unit: l.unit || l.item?.unit }))} />
            <Button type="button" variant="ghost" size="sm" onClick={() => setHelpOpen(true)}>
              <Keyboard aria-hidden="true" className="h-4 w-4" />
              {t('sales:entry.shortcutsButton')}
            </Button>
          </div>
        </SectionCard>
        {errors['lines'] ? <p className="text-sm text-danger">{fieldError(errors['lines'])}</p> : null}

        <SectionCard title={t('sales:entry.section.notesTerms')}>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label={askedFor(t('sales:entry.notes'), rules.narrationRequired)} id={`${baseId}-notes`}>
              <Textarea {...narrationProps(rules)} id={`${baseId}-notes`} value={notes} maxLength={2000} rows={3} disabled={disabled} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <Field label={t('sales:entry.terms')} id={`${baseId}-terms`}>
              <Textarea id={`${baseId}-terms`} value={terms} maxLength={2000} rows={3} disabled={disabled} onChange={(e) => setTerms(e.target.value)} />
            </Field>
          </div>
        </SectionCard>
        <p className="text-xs text-text-subtle">{t('sales:entry.shortcuts')}</p>
        </div>

        <aside aria-label={t('sales:totals.title')} className="xl:sticky xl:top-20">
          {live ? (
            <SalesTotalsPanel
              totals={liveTcs ? { ...live.result.totals, grandTotal: sumMoney([live.result.totals.grandTotal, liveTcs.amount]) } : live.result.totals}
              regime={live.result.regime}
              stateHalfLabel={live.result.stateHalfLabel}
              breakup={live.result.breakup}
              tcs={liveTcs}
              live
            />
          ) : serverTotals && doc ? (
            <SalesTotalsPanel totals={serverTotals} regime={doc.taxRegime} stateHalfLabel={doc.stateHalfLabel} breakup={doc.breakup} tcs={doc.tcs} />
          ) : (
            <div className="rounded-lg border border-border bg-surface p-5 text-sm text-text-muted shadow-card" data-testid="sales-totals-empty">
              {t('sales:totals.empty')}
            </div>
          )}
        </aside>
        </div>

        {template ? null : (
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
<Button type="button" variant={postAllowed || submitAllowed ? 'outline' : 'primary'} loading={busy} onClick={() => void saveDraft()}>
                {reviewer ? t('sales:entry.saveCorrection') : t('sales:entry.saveDraft')}
              </Button>
</SaveTip>
            ) : null}
            {submitAllowed ? (
              <SaveTip action="submit">
<Button type="button" variant={postAllowed ? 'outline' : 'primary'} loading={busy} onClick={() => void saveAndSubmit()}>
                {t('sales:entry.saveAndSubmit')}
              </Button>
</SaveTip>
            ) : null}
            {postAllowed ? (
              <SaveTip action="post">
<Button type="button" loading={busy} onClick={() => void saveAndPost()}>
                {invoice ? t('sales:entry.saveAndPost') : t('sales:entry.saveAndIssue')}
              </Button>
</SaveTip>
            ) : null}
              </>
            }
          />
        )}
      </div>

      <SalesEntryShortcutSheet open={helpOpen} onOpenChange={setHelpOpen} />

      <Dialog open={newCustomerOpen} onOpenChange={setNewCustomerOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto pb-0">
          <DialogHeader>
            <DialogTitle>{t('sales:entry.newCustomer')}</DialogTitle>
            <DialogDescription>{t('sales:entry.newCustomerBody')}</DialogDescription>
          </DialogHeader>
          <PartyForm
            mode="create"
            defaultPartyType="customer"
            onSaved={(party) => {
              setNewCustomerOpen(false);
              pickCustomer({ id: party.id, name: party.name, gstin: party.gstin, stateCode: party.stateCode, creditDays: party.creditDays });
            }}
            onCancel={() => setNewCustomerOpen(false)}
          />
        </DialogContent>
      </Dialog>

      {postTarget && orderType ? (
        <IssueSalesDocumentDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              const saved = postTarget;
              setPostTarget(null);
              // Closed without issuing: the draft is saved; take the user to it.
              if (!dialogFinished.current) onDone(saved.document, 'draft', { warnings: saved.warnings });
            }
          }}
          type={orderType}
          doc={postTarget.document}
          warnings={postTarget.warnings}
          onConfirm={confirmIssue}
          onSubmitInstead={submitInstead}
        />
      ) : null}
      {postTarget && !orderType ? (
        <PostSalesDocumentDialog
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

/** The remaining quantity the server warned about for a converted line (`SALES_CONVERSION_EXCEEDS_REMAINING`), by the line's server number. */
function remainingWarning(doc: SalesDocumentDetail, lineNo: number): string | null {
  const issue = doc.issues.warnings.find((w) => w.code === 'SALES_CONVERSION_EXCEEDS_REMAINING' && (w.lineNo === lineNo || w.params?.['lineNo'] === lineNo));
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

export const SalesDocumentEntry = withLeaveGuard(SalesDocumentEntryForm);
