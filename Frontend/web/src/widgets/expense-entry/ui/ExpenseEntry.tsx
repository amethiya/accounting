import { PLACE_OF_SUPPLY_CODES } from '@books/shared';
import type { ExpenseDetail, ExpenseIssue, ExpenseItcEligibility, ExpenseReceiptView } from '@books/shared';
import { Keyboard, Plus, Repeat, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { ExpenseEntryShortcutSheet } from './ExpenseEntryShortcutSheet.js';
import { askedFor, narrationProps, useEntryRules } from '../../../entities/company-settings/index.js';
import { useCostCentreOptions } from '../../../entities/cost-centre/index.js';
import {
  ExpenseIssuesBanner,
  ExpensePartyCombobox,
  ExpenseTotalsPanel,
  RcmBadge,
  computeLiveExpenseTotals,
  expenseLinesFromDetail,
  expenseNonBlankRows,
  expenseServerFormErrors,
  isBlankExpenseLine,
  isValidGstin,
  newExpenseLine,
  normalizeGstin,
  useExpenseDefaults,
  useExpenseTaxRates,
  useInvalidateExpenses,
  validateExpense,
  validateExpenseTemplate,
  vendorStateOf,
} from '../../../entities/expense/index.js';
import type { ExpenseLineState, ExpensePartyOption, ExpenseTemplateHandle, ExpenseTemplateSeed, ExpenseVendorValue, FormErrors } from '../../../entities/expense/index.js';
import { ReadFromReceiptBox } from '../../../entities/expense-receipt/index.js';
import { useFetchReviewStatus, useReviewerName } from '../../../entities/review-item/index.js';
import { PostExpenseDialog, usePostExpense } from '../../../features/post-expense/index.js';
import { SubmitForReviewDialog, useSubmitForReview } from '../../../features/submit-for-review/index.js';
import { PartyForm } from '../../../features/upsert-party/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { createExpense, updateExpense } from '../../../shared/api/expenses.js';
import type { ExpenseWrite } from '../../../shared/api/expenses.js';
import { getMaster } from '../../../shared/api/masters.js';
import { useKeyboardShortcuts } from '../../../shared/hooks/useKeyboardShortcuts.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { enumLabel, stateName, translateApiError, useExpensesTranslation, useFieldErrorText } from '../../../shared/i18n/index.js';
import { addDaysIso, todayIso } from '../../../shared/lib/dates.js';
import { attemptKeys } from '../../../shared/lib/idempotency.js';
import { formatMoney } from '../../../shared/lib/money.js';
import {
  Alert,
  Button,
  Combobox,
  DecimalField,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  FormActions,
  Input,
  SectionCard,
  SegmentedControl,
  Select,
  Textarea,
  toast, SaveTip } from '../../../shared/ui/index.js';
import { withLeaveGuard } from '../../../shared/ui/leaveGuard.js';

export type ExpenseEntryOutcome = 'draft' | 'edited' | 'posted' | 'submitted';

export interface ExpenseEntryExtra {
  warnings?: ExpenseIssue[] | undefined;
  reviewer?: string | undefined;
  number?: string | null | undefined;
  submitError?: string | undefined;
}

export interface ExpenseEntryProps {
  /**
   * `create` / `edit`: the author's form with Save draft, Save & submit and Save & post as the permissions allow.
   * `reviewer`: the review screen's "Correct before approving": Save only, against the client's company.
   * `template`: a form without its own save actions, for a host that saves it elsewhere (recurring profiles, T-1513 D3): no date,
   * no vendor bill number or date, no receipt region, "Due in N days" instead of a due date.
   */
  mode: 'create' | 'edit' | 'reviewer' | 'template';
  /** `template` mode: the saved template's values to start from (a recurring profile being edited). */
  templateSeed?: ExpenseTemplateSeed | undefined;
  /** `template` mode: filled with the functions the host calls to read the template and show server problems. */
  templateHandle?: { current: ExpenseTemplateHandle | null } | undefined;
  /** `template` mode: show the form read-only (an ended profile, or a viewer who may not edit). */
  templateReadOnly?: boolean | undefined;
  /** The client the expense belongs to (reviewer mode only). Never typed in: it comes from the review item. */
  companyId?: string | undefined;
  /** False when the expense already has a review item or direct posting is not allowed: Save draft only. Defaults to true. */
  directActionsAllowed?: boolean | undefined;
  doc?: ExpenseDetail | undefined;
  /** The right-hand "Receipt" region (the receipt panel). Renders nothing when omitted. */
  receiptRegion?: ReactNode;
  /** New expense: the receipts held by the form, sent as `receiptIds` on the first save (T-1512 D1b, D4). */
  receiptIds?: readonly string[] | undefined;
  /**
   * A receipt that was just read, with its suggestion: the form fills from it once per receipt, never over a field the user
   * changed since the form opened, and never saves anything (T-1512 D4, Q-EXP-19 A).
   */
  extractedReceipt?: ExpenseReceiptView | null | undefined;
  onDone: (doc: ExpenseDetail, outcome: ExpenseEntryOutcome, extra?: ExpenseEntryExtra) => void;
  onCancel: () => void;
  /** After a version conflict: the page reloads the expense and rebuilds the form. */
  onReload?: (() => void) | undefined;
}

const COLUMNS = '[@container_(min-width:62rem)]:grid-cols-[1.75rem_minmax(10rem,2fr)_minmax(8rem,2fr)_7.5rem_8.5rem_8rem_3.75rem_minmax(6.5rem,1fr)_2rem]';
const CELL_ORDER = ['category', 'description', 'amount'] as const;
const cellId = (baseId: string, row: number, col: string): string => `${baseId}-r${row}-${col}`;
const CELL = 'h-8 py-1 text-sm';
const ITC_VALUES: readonly ExpenseItcEligibility[] = ['eligible', 'ineligible', 'reversal'];
const NO_GST = '__none__';
const WARN_CLASS = 'border-warning ring-1 ring-warning';
const LINK_CLASS = 'rounded-sm text-xs font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Keyboard-first expense entry (T-1511 D4, D5, D6). Header: date, Paid / On credit, the account paid from (Cash by default)
 * or the supplier and due date, the vendor (a Masters party, or just a name with an optional GSTIN), the vendor's own bill
 * number and date, and a "More" section. Line grid: category, description, amount, GST ("No GST" first), input tax credit and
 * reverse charge per line, with taxable, tax and total per line computed live by the shared `computeExpenseTax`. Totals panel:
 * taxable, CGST and SGST (UTGST where it applies) or IGST, reverse-charge tax, credit, GST added to cost, round-off and the
 * total. After a save the server's stored figures replace the live ones (the server wins). Actions follow the permissions and
 * the review state: Save draft, Save & submit, Save & post (after a confirmation that lists what will hit the books). Enter
 * moves along the line and adds a line at the end, Ctrl/Cmd+Enter saves the draft, Alt+Backspace removes the line, `?` opens
 * the key list.
 */
function ExpenseEntryForm({
  mode,
  companyId,
  doc,
  directActionsAllowed = true,
  receiptRegion,
  receiptIds,
  extractedReceipt,
  templateSeed,
  templateHandle,
  templateReadOnly = false,
  onDone,
  onCancel,
  onReload,
}: ExpenseEntryProps) {
  const reviewer = mode === 'reviewer';
  const rules = useEntryRules('expense', !reviewer);
  const template = mode === 'template';
  const seeded = Boolean(doc ?? templateSeed);
  const { t } = useExpensesTranslation();
  const fieldError = useFieldErrorText();
  const baseId = useId();
  const canCreate = usePermission('expenses.create');
  const canEdit = usePermission('expenses.edit');
  const canApprove = usePermission('expenses.approve');
  const canAddSupplier = usePermission('masters.create');
  const canFixCategories = usePermission('accounting.create');
  const editing = mode === 'edit' || reviewer;
  const draftAllowed = template ? false : reviewer ? true : mode === 'create' ? canCreate : canEdit;
  const postAllowed = !reviewer && draftAllowed && directActionsAllowed && canApprove;
  const submitAllowed = !reviewer && draftAllowed && directActionsAllowed && canCreate;

  const defaultsQuery = useExpenseDefaults(companyId);
  const defaults = defaultsQuery.data;
  const taxRatesQuery = useExpenseTaxRates(companyId);
  const taxRates = useMemo(() => taxRatesQuery.data ?? [], [taxRatesQuery.data]);
  const categories = useMemo(() => defaults?.categories ?? [], [defaults]);

  // ------------------------------------------------------------------ form state
  const initialVendor = ((): ExpenseVendorValue => {
    if (!doc) return templateSeed ? { party: templateSeed.party, typedName: templateSeed.vendorName } : { party: null, typedName: '' };
    if (doc.vendor.source === 'party' && doc.party) {
      return {
        party: {
          id: doc.party.id,
          name: doc.party.name,
          gstin: doc.vendor.gstin,
          stateCode: doc.vendor.stateCode,
          creditDays: null,
        },
        typedName: '',
      };
    }
    return { party: null, typedName: doc.vendor.name ?? '' };
  })();
  const [date, setDate] = useState(doc?.date ?? todayIso());
  const [paymentMode, setPaymentMode] = useState<'paid' | 'payable'>(doc?.paymentMode ?? templateSeed?.paymentMode ?? 'paid');
  const [paidFromLedgerId, setPaidFromLedgerId] = useState(doc?.paidFrom?.id ?? templateSeed?.paidFromLedgerId ?? '');
  const [vendor, setVendor] = useState<ExpenseVendorValue>(initialVendor);
  const [vendorGstin, setVendorGstin] = useState(doc ? (doc.vendor.source === 'typed' ? (doc.vendor.gstin ?? '') : '') : (templateSeed?.vendorGstin ?? ''));
  const [vendorStateCode, setVendorStateCode] = useState(
    doc ? (doc.vendor.source === 'typed' && !doc.vendor.gstin ? doc.vendor.stateCode : '') : (templateSeed?.vendorStateCode ?? ''),
  );
  const [vendorBillNumber, setVendorBillNumber] = useState(doc?.vendorBillNumber ?? '');
  const [vendorBillDate, setVendorBillDate] = useState(doc?.vendorBillDate ?? doc?.date ?? todayIso());
  const [billDateTouched, setBillDateTouched] = useState(Boolean(doc?.vendorBillDate));
  const [dueDate, setDueDate] = useState(doc?.dueDate ?? '');
  const [dueTouched, setDueTouched] = useState(Boolean(doc?.dueDate));
  const [dueInDays, setDueInDays] = useState(templateSeed?.dueInDays ?? '');
  const [dueInTouched, setDueInTouched] = useState(Boolean(templateSeed));
  const [placeOfSupply, setPlaceOfSupply] = useState(doc?.placeOfSupply ?? templateSeed?.placeOfSupply ?? '');
  const [posTouched, setPosTouched] = useState(seeded);
  const [pricesIncludeTax, setPricesIncludeTax] = useState(doc?.pricesIncludeTax ?? templateSeed?.pricesIncludeTax ?? true);
  const [includeTouched, setIncludeTouched] = useState(seeded);
  const [roundOffEnabled, setRoundOffEnabled] = useState(doc?.roundOffEnabled ?? templateSeed?.roundOffEnabled ?? false);
  const [roundTouched, setRoundTouched] = useState(seeded);
  const [reference, setReference] = useState(doc?.reference ?? templateSeed?.reference ?? '');
  const [notes, setNotes] = useState(doc?.notes ?? templateSeed?.notes ?? '');
  const costCentres = useCostCentreOptions(companyId);
  const [costCentreId, setCostCentreId] = useState(doc?.costCentre?.id ?? templateSeed?.costCentreId ?? '');
  const [lines, setLines] = useState<ExpenseLineState[]>(() =>
    doc ? expenseLinesFromDetail(doc) : templateSeed && templateSeed.lines.length > 0 ? templateSeed.lines : [newExpenseLine()],
  );
  const [errors, setErrors] = useState<FormErrors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [newSupplierOpen, setNewSupplierOpen] = useState(false);
  const version = useRef(doc?.version ?? 0);
  const [keys] = useState(attemptKeys);
  const focusAfter = useRef<{ row: number; col: string } | null>(null);

  // The company's defaults arrive after first render: fill what the user has not decided yet.
  useEffect(() => {
    if (!defaults || seeded) return;
    if (!includeTouched) setPricesIncludeTax(defaults.pricesIncludeTax);
    if (!roundTouched) setRoundOffEnabled(defaults.roundOff.enabled);
    setPaidFromLedgerId((current) => current || defaults.defaultPaidFromLedger?.id || '');
  }, [defaults, seeded, includeTouched, roundTouched]);
  // The place of supply defaults to the company's own state (Q-PUR-19 A).
  useEffect(() => {
    if (!posTouched && !seeded && defaults?.recipient.stateCode && placeOfSupply === '') setPlaceOfSupply(defaults.recipient.stateCode);
  }, [defaults, posTouched, seeded, placeOfSupply]);
  // The vendor bill date starts as the expense date and never runs past it.
  useEffect(() => {
    if (doc || template) return;
    if (!billDateTouched) setVendorBillDate(date);
    else if (vendorBillDate > date) setVendorBillDate(date);
  }, [date, billDateTouched, doc, template, vendorBillDate]);
  // The due date (on credit) follows the supplier's credit days or the company's terms until the user sets it (T-1503 D3).
  useEffect(() => {
    if (dueTouched || doc || template || paymentMode !== 'payable') return;
    const days = vendor.party?.creditDays ?? defaults?.defaultPaymentTermsDays;
    const base = vendorBillNumber.trim() ? vendorBillDate : date;
    if (days !== undefined && base) setDueDate(addDaysIso(base, days));
  }, [date, vendorBillDate, vendorBillNumber, vendor.party, defaults, dueTouched, doc, template, paymentMode]);
  // A template's "due in N days" follows the supplier's credit days or the company's terms until the user sets it.
  useEffect(() => {
    if (!template || dueInTouched || paymentMode !== 'payable') return;
    const days = vendor.party?.creditDays ?? defaults?.defaultPaymentTermsDays;
    if (days !== undefined) setDueInDays(String(days));
  }, [template, dueInTouched, paymentMode, vendor.party, defaults]);

  // ------------------------------------------------------------------ receipt prefill (T-1512 D4)
  /** Fields the reader was unsure of: outlined with "Check this" until the user edits them. */
  const [lowFields, setLowFields] = useState<ReadonlySet<string>>(new Set());
  const [nameMatch, setNameMatch] = useState<{
    partyId: string;
    name: string;
  } | null>(null);
  const [impliedRate, setImpliedRate] = useState(false);
  const [readFrom, setReadFrom] = useState<ExpenseReceiptView['extraction']>(null);
  const appliedReceipts = useRef(new Set<string>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const pristine = useRef({ date, vendorBillDate });
  const latest = useRef({
    date,
    vendor,
    vendorGstin,
    vendorBillNumber,
    billDateTouched,
    includeTouched,
    lines,
  });
  latest.current = {
    date,
    vendor,
    vendorGstin,
    vendorBillNumber,
    billDateTouched,
    includeTouched,
    lines,
  };
  const clearLow = (field: string) => setLowFields((prev) => (prev.has(field) ? new Set([...prev].filter((f) => f !== field)) : prev));
  const lowClass = (field: string) => (lowFields.has(field) ? WARN_CLASS : '');

  useEffect(() => {
    const receipt = extractedReceipt;
    const suggestion = receipt?.suggestion;
    if (!receipt || !suggestion || doc || reviewer) return;
    if (appliedReceipts.current.has(receipt.id)) return;
    appliedReceipts.current.add(receipt.id);
    void (async () => {
      const { body, matches, lowConfidenceFields } = suggestion;
      let party: ExpensePartyOption | null = null;
      if (body.partyId) {
        try {
          const row = await getMaster('parties', body.partyId);
          party = {
            id: row.id,
            name: row.name,
            gstin: row.gstin,
            stateCode: row.stateCode,
            creditDays: row.creditDays,
          };
        } catch {
          party = null;
        }
      }
      if (!mounted.current) return;
      const now = latest.current;
      const low = new Set<string>();
      const keep = (field: string) => {
        if (lowConfidenceFields.includes(field)) low.add(field);
      };
      // A field the user already changed since the form opened is left alone.
      if (body.date && now.date === pristine.current.date) {
        setDate(body.date);
        keep('date');
      }
      if (body.vendorBillDate && !now.billDateTouched) {
        setBillDateTouched(true);
        setVendorBillDate(body.vendorBillDate);
        keep('vendorBillDate');
      }
      if (body.vendorBillNumber && now.vendorBillNumber === '') {
        setVendorBillNumber(body.vendorBillNumber);
        keep('vendorBillNumber');
      }
      if (now.vendor.party === null && now.vendor.typedName === '') {
        if (party) {
          setVendor({ party, typedName: '' });
          setVendorGstin('');
          setVendorStateCode('');
          keep('partyId');
          if (matches.party?.by === 'name') setNameMatch({ partyId: party.id, name: party.name });
        } else if (body.vendorName) {
          setVendor({ party: null, typedName: body.vendorName });
          if (body.vendorGstin && now.vendorGstin === '') setVendorGstin(body.vendorGstin);
          keep('vendorName');
        }
      }
      const first = body.lines[0];
      if (first && now.lines.every(isBlankExpenseLine)) {
        setLines([
          {
            ...newExpenseLine(),
            categoryId: first.categoryId ?? '',
            amount: first.amount ?? '',
            taxRateId: first.taxRateId ?? '',
          },
        ]);
        if (!now.includeTouched) {
          setIncludeTouched(true);
          setPricesIncludeTax(true);
        }
        keep('amount');
        keep('taxRateId');
        setImpliedRate(matches.taxRate?.by === 'implied');
      }
      setLowFields(low);
      setReadFrom(receipt.extraction);
    })();
  }, [extractedReceipt, doc, reviewer]);

  const pickVendor = (next: ExpenseVendorValue) => {
    clearLow('partyId');
    clearLow('vendorName');
    setNameMatch(null);
    setVendor(next);
    if (next.party) {
      setVendorGstin('');
      setVendorStateCode('');
    }
    setErrors((e) => ({ ...e, partyId: '', vendorName: '' }));
  };

  const invalidate = useInvalidateExpenses(companyId);
  const post = usePostExpense();
  const submitMutation = useSubmitForReview();
  const fetchStatus = useFetchReviewStatus();
  const reviewerName = useReviewerName();
  const [postTarget, setPostTarget] = useState<ExpenseWrite | null>(null);
  const [submitTarget, setSubmitTarget] = useState<{
    saved: ExpenseWrite;
    reviewer: string;
  } | null>(null);
  const dialogFinished = useRef(false);

  // ------------------------------------------------------------------ lines
  const setLine = (row: number, patch: Partial<ExpenseLineState>) => setLines((prev) => prev.map((l, i) => (i === row ? { ...l, ...patch } : l)));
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
    setLines((prev) => [...prev, newExpenseLine()]);
    focusAfter.current = { row: lines.length, col: 'category' };
  };
  useEffect(() => {
    const target = focusAfter.current;
    if (target && lines.length > target.row) {
      focusAfter.current = null;
      focusCell(target.row, target.col);
    }
  }, [lines.length, focusCell]);
  const removeLine = (row: number) => setLines((prev) => (prev.length <= 1 ? [newExpenseLine()] : prev.filter((_, i) => i !== row)));

  const pickCategory = (row: number, categoryId: string | null) => {
    setErrors((e) => ({ ...e, [`lines.${row}.categoryId`]: '' }));
    setLine(row, { categoryId: categoryId ?? '' });
    if (categoryId) focusCell(row, 'description');
  };

  // ------------------------------------------------------------------ live totals
  const recipient = defaults?.recipient ?? doc?.recipient ?? null;
  // Fail closed: until the company's profile has answered, ITC and reverse charge are not offered.
  const recipientRegistered = Boolean(recipient?.gstin);
  const recipientKnown = recipient !== null;
  const gstinTyped = normalizeGstin(vendorGstin);
  const vendorRegistered = vendor.party ? Boolean(vendor.party.gstin) : gstinTyped !== '' && isValidGstin(gstinTyped);
  const live = useMemo(
    () =>
      computeLiveExpenseTotals({
        lines,
        taxRates,
        categories,
        draft: {
          party: vendor.party,
          vendorGstin,
          vendorStateCode,
          placeOfSupply,
          pricesIncludeTax,
          roundOffEnabled,
        },
        companyStateCode: recipient?.stateCode ?? null,
        recipientRegistered,
      }),
    [lines, taxRates, categories, vendor.party, vendorGstin, vendorStateCode, placeOfSupply, pricesIncludeTax, roundOffEnabled, recipient?.stateCode, recipientRegistered],
  );
  const vendorState = vendorStateOf({
    party: vendor.party,
    vendorGstin,
    vendorStateCode,
  });
  const interState = Boolean(vendorState && placeOfSupply && vendorState !== placeOfSupply);
  const filled = lines.filter((l) => !isBlankExpenseLine(l));
  const allRcm = filled.length > 0 && filled.every((l) => l.reverseCharge && l.taxRateId !== '');
  const anyRcm = filled.some((l) => l.reverseCharge && l.taxRateId !== '');
  const payable = paymentMode === 'payable';
  const showUnregistered = !vendorRegistered && (payable ? Boolean(vendor.party) : true);

  // ------------------------------------------------------------------ save
  const buildDraft = () => ({
    date,
    paymentMode,
    paidFromLedgerId,
    party: vendor.party as ExpensePartyOption | null,
    vendorName: vendor.typedName,
    vendorGstin,
    vendorStateCode,
    vendorBillNumber,
    vendorBillDate,
    dueDate,
    placeOfSupply,
    pricesIncludeTax,
    roundOffEnabled,
    reference,
    notes,
    costCentreId,
    recipientRegistered,
    lines,
  });

  function showServerError(error: unknown) {
    if (error instanceof ApiError) {
      const mapped = expenseServerFormErrors(error.fieldIssues, error.reason, error.params, expenseNonBlankRows(lines));
      if (Object.keys(mapped).length > 0) setErrors((prev) => ({ ...prev, ...mapped }));
      if (error.status === 409 && (error.reason === 'EXPENSE_VERSION_CONFLICT' || error.reason === 'REVIEW_DOCUMENT_LOCKED')) setStale(true);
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
          setBanner(t('expenses:entry.fixErrors'));
          return null;
        }
        const { date: _date, dueDate: _due, vendorBillNumber: _n, vendorBillDate: _d, ...draft } = buildDraft();
        void [_date, _due, _n, _d];
        const built = validateExpenseTemplate({ ...draft, dueInDays });
        setErrors(built.errors);
        if (!built.template) setBanner(t('expenses:entry.fixErrors'));
        return built.template;
      },
      showServerError,
    };
  }

  async function save(): Promise<ExpenseWrite | null> {
    setBanner(null);
    setStale(false);
    if (!placeOfSupply) {
      setErrors({ placeOfSupply: 'REQUIRED' });
      setBanner(t('expenses:entry.fixErrors'));
      return null;
    }
    const built = validateExpense(buildDraft());
    setErrors(built.errors);
    if (!built.body || Object.keys(built.errors).length > 0) {
      setBanner(t('expenses:entry.fixErrors'));
      return null;
    }
    setBusy(true);
    try {
      const body = !editing && receiptIds && receiptIds.length > 0 ? { ...built.body, receiptIds: [...receiptIds] } : built.body;
      const saved = !editing || !doc ? await createExpense(body, keys.keyFor(body)) : await updateExpense(doc.id, built.body, version.current, companyId);
      version.current = saved.expense.version;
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
    if (template || !draftAllowed || busy) return;
    const saved = await save();
    if (saved)
      onDone(saved.expense, reviewer || editing ? 'edited' : 'draft', {
        warnings: saved.warnings,
      });
  }

  /** Saves the draft, then the post confirmation shows the server's warnings and the voucher lines for exactly what was saved. */
  async function saveAndPost() {
    if (!postAllowed || busy) return;
    const saved = await save();
    if (!saved) return;
    dialogFinished.current = false;
    setPostTarget(saved);
  }

  async function confirmPost() {
    if (!postTarget) return;
    const result = await post.mutateAsync({
      id: postTarget.expense.id,
      expectedVersion: postTarget.expense.version,
    });
    dialogFinished.current = true;
    toast({
      tone: 'success',
      title: t('expenses:toast.posted', {
        number: result.expense.number ?? '',
      }),
    });
    onDone(result.expense, 'posted', { warnings: result.warnings });
  }

  async function submitSaved(saved: ExpenseWrite, who: string) {
    dialogFinished.current = true;
    try {
      const response = await submitMutation.mutateAsync({
        documentType: 'expense',
        documentId: saved.expense.id,
        documentVersion: saved.expense.version,
      });
      const number = response.item.documentNumber ?? saved.expense.number;
      toast({
        tone: 'success',
        title: number ? t('expenses:toast.submittedNumbered', { number, reviewer: who }) : t('expenses:toast.submitted', { reviewer: who }),
      });
      onDone(saved.expense, 'submitted', { reviewer: who, number });
    } catch (error) {
      // The draft stays; the expense page shows it with the reason and the Submit button.
      onDone(saved.expense, 'draft', {
        warnings: saved.warnings,
        submitError: translateApiError(error),
      });
    }
  }

  /** Review turned out to be on when posting: submit the saved draft instead. */
  async function submitInstead() {
    if (!postTarget) return;
    const status = await fetchStatus('expense', postTarget.expense.id);
    await submitSaved(postTarget, reviewerName.ofStatus(status));
  }

  async function saveAndSubmit() {
    if (!submitAllowed || busy) return;
    const saved = await save();
    if (!saved) return;
    try {
      const status = await fetchStatus('expense', saved.expense.id);
      if (!status.capabilities.canSubmit) {
        onDone(saved.expense, 'draft', { warnings: saved.warnings });
        return;
      }
      dialogFinished.current = false;
      setSubmitTarget({ saved, reviewer: reviewerName.ofStatus(status) });
    } catch (error) {
      onDone(saved.expense, 'draft', {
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
      focusCell(Math.max(0, Math.min(row, lines.length - 2)), 'category');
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
    else focusCell(row + 1, 'category');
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
  const itcDisabled = disabled || !recipientRegistered;
  const posOptions = useMemo(
    () =>
      PLACE_OF_SUPPLY_CODES.map((code) => ({
        value: code,
        label: `${stateName(t, code)} (${code})`,
      })),
    [t],
  );
  const categoryOptions = useMemo(
    () =>
      categories.map((c) => ({
        value: c.id,
        label: c.name,
        disabled: !c.usable,
        ...(c.reason ? { hint: t(`expenses:entry.categoryReason.${c.reason}`) } : {}),
      })),
    [categories, t],
  );
  const unusableCount = categories.filter((c) => !c.usable).length;
  const rateOptionsFor = (current: string) => {
    const active = taxRates.filter((r) => r.status === 'active').map((r) => ({ value: r.id, label: r.name }));
    if (current && !active.some((o) => o.value === current)) {
      const known = taxRates.find((r) => r.id === current);
      if (known) active.push({ value: known.id, label: known.name });
    }
    return [{ value: NO_GST, label: t('expenses:entry.grid.noGst') }, ...active];
  };
  const itcOptions = ITC_VALUES.map((v) => ({
    value: v,
    label: enumLabel(t, 'itcEligibility', v),
  }));
  const paidFromOptions = useMemo(() => {
    const list = defaults?.paidFromLedgers ?? [];
    const sorted = [...list].sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'cash' ? -1 : 1));
    const options = sorted.map((l) => ({
      value: l.id,
      label: `${l.name} · ${t(`expenses:entry.paidFromKind.${l.kind}`)}`,
    }));
    if (paidFromLedgerId && !options.some((o) => o.value === paidFromLedgerId) && doc?.paidFrom) options.push({ value: doc.paidFrom.id, label: doc.paidFrom.name });
    return options;
  }, [defaults, paidFromLedgerId, doc, t]);
  const toggleAllRcm = () => setLines((prev) => prev.map((l) => (l.taxRateId ? { ...l, reverseCharge: !allRcm } : l)));
  const gstinState = gstinTyped.length >= 2 && /^\d{2}/.test(gstinTyped) && PLACE_OF_SUPPLY_CODES.includes(gstinTyped.slice(0, 2)) ? gstinTyped.slice(0, 2) : null;
  const gstinLooksWrong = gstinTyped.length >= 15 && !isValidGstin(gstinTyped);
  const needsVendorState = !vendor.party && gstinTyped === '' && anyRcm;
  const serverTotals = doc?.totals;
  const activePaymentMode = doc && !live ? doc.paymentMode : paymentMode;

  const form = (
    <div className="flex min-w-0 flex-col gap-6 [container-type:inline-size]">
      {banner ? (
        <Alert
          tone="danger"
          title={banner}
          description={
            stale && onReload ? (
              <Button type="button" variant="outline" size="sm" onClick={onReload}>
                {t('expenses:entry.reload')}
              </Button>
            ) : undefined
          }
        />
      ) : null}
      {defaults && !defaults.recipient.stateCode ? <Alert tone="warning" title={t('expenses:entry.noCompanyState')} /> : null}
      {doc ? <ExpenseIssuesBanner blocking={doc.issues.blocking} warnings={doc.issues.warnings} /> : null}
      {showUnregistered ? (
        <p className="rounded-md border border-border bg-surface-muted px-3 py-2 text-sm text-text-muted" data-testid="unregistered-banner">
          {t('expenses:entry.unregisteredVendor')}
        </p>
      ) : null}
      {recipientKnown && !recipientRegistered ? (
        <p className="rounded-md border border-border bg-surface-muted px-3 py-2 text-sm text-text-muted" data-testid="no-gstin-banner">
          {t('expenses:entry.noCompanyGstin')}
        </p>
      ) : null}

      <SectionCard title={t('expenses:entry.section.paidTo')} description={t('expenses:entry.section.paidToHint')}>
      <div className="grid gap-4 [@container_(min-width:34rem)]:grid-cols-2 [@container_(min-width:56rem)]:grid-cols-3">
        {template ? null : (
          <Field label={t('expenses:entry.date')} error={fieldError(errors['date'])} id={`${baseId}-date`}>
            <Input
              id={`${baseId}-date`}
              type="date"
              value={date}
              disabled={disabled}
              onChange={(e) => {
                clearLow('date');
                setDate(e.target.value);
              }}
              aria-invalid={Boolean(errors['date'])}
              className={lowClass('date')}
            />
            <CheckThis on={lowFields.has('date')} />
          </Field>
        )}
        <div className="flex flex-col gap-1">
          <span id={`${baseId}-payment-label`} className="text-sm font-medium text-text">
            {t('expenses:entry.payment')}
          </span>
          <SegmentedControl
            aria-label={t('expenses:entry.payment')}
            value={paymentMode}
            onValueChange={(v) => {
              setPaymentMode(v === 'payable' ? 'payable' : 'paid');
              setErrors((e) => ({ ...e, partyId: '', paidFromLedgerId: '' }));
            }}
            options={[
              { value: 'paid', label: t('expenses:entry.paymentPaid') },
              { value: 'payable', label: t('expenses:entry.paymentPayable') },
            ]}
          />
        </div>
        {payable && template ? (
          <Field label={t('expenses:entry.dueInDays')} error={fieldError(errors['dueInDays'])} id={`${baseId}-duein`}>
            <Input
              id={`${baseId}-duein`}
              inputMode="numeric"
              value={dueInDays}
              maxLength={3}
              autoComplete="off"
              disabled={disabled}
              onChange={(e) => {
                setDueInTouched(true);
                setDueInDays(e.target.value.replace(/\D/g, ''));
                setErrors((prev) => ({ ...prev, dueInDays: '' }));
              }}
              aria-invalid={Boolean(errors['dueInDays'])}
            />
            <span className="text-xs text-text-muted">{t('expenses:entry.dueInDaysHint')}</span>
          </Field>
        ) : payable ? (
          <Field label={t('expenses:entry.dueDate')} error={fieldError(errors['dueDate'])} id={`${baseId}-due`}>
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
        ) : (
          <Field label={t('expenses:entry.paidFrom')} error={fieldError(errors['paidFromLedgerId'])} id={`${baseId}-paidfrom`}>
            <Select
              id={`${baseId}-paidfrom`}
              options={paidFromOptions}
              value={paidFromLedgerId}
              placeholder={t('expenses:entry.pickPaidFrom')}
              disabled={disabled}
              onValueChange={(v) => {
                setPaidFromLedgerId(v);
                setErrors((e) => ({ ...e, paidFromLedgerId: '' }));
              }}
              aria-invalid={Boolean(errors['paidFromLedgerId'])}
            />
          </Field>
        )}

        <Field label={payable ? t('expenses:entry.supplier') : t('expenses:entry.vendor')} error={fieldError(errors['partyId'] ?? errors['vendorName'])} id={`${baseId}-vendor`}>
          <ExpensePartyCombobox
            id={`${baseId}-vendor`}
            value={payable ? { party: vendor.party, typedName: '' } : vendor}
            onChange={pickVendor}
            allowTyped={!payable}
            {...(companyId ? { companyId } : {})}
            autoSelect
            clearable
            disabled={disabled}
            placeholder={payable ? t('expenses:entry.supplierPlaceholder') : t('expenses:entry.vendorPlaceholder')}
            aria-invalid={Boolean(errors['partyId'])}
            className={lowClass('partyId') || lowClass('vendorName') ? 'rounded-md ring-1 ring-warning' : ''}
          />
          <CheckThis on={lowFields.has('partyId')} />
          <CheckThis on={lowFields.has('vendorName')} />
          {vendor.party && nameMatch?.partyId === vendor.party.id ? (
            <span className="flex flex-wrap items-center gap-2 text-xs text-text-muted" data-testid="name-match">
              {t('expenses:receipts.prefill.matchedByName', {
                name: nameMatch.name,
              })}
              <button type="button" onClick={() => pickVendor({ party: null, typedName: '' })} className={LINK_CLASS}>
                {t('expenses:receipts.prefill.notThisVendor')}
              </button>
            </span>
          ) : null}
          {vendor.party ? (
            <span className="text-xs text-text-muted" data-testid="vendor-facts">
              {[vendor.party.gstin ?? t('expenses:vendor.unregistered'), stateName(t, vendor.party.stateCode)].filter(Boolean).join(' · ')}
            </span>
          ) : null}
          {canAddSupplier && !reviewer ? (
            <button type="button" onClick={() => setNewSupplierOpen(true)} className={`self-start ${LINK_CLASS}`}>
              {t('expenses:entry.newSupplier')}
            </button>
          ) : null}
        </Field>
        {!vendor.party && !payable ? (
          <Field
            label={t('expenses:entry.vendorGstin')}
            error={fieldError(errors['vendorGstin']) ?? (gstinLooksWrong ? fieldError('GSTIN_INVALID') : undefined)}
            id={`${baseId}-gstin`}
          >
            <Input
              id={`${baseId}-gstin`}
              value={vendorGstin}
              maxLength={15}
              autoComplete="off"
              disabled={disabled}
              onChange={(e) => {
                setVendorGstin(e.target.value.toUpperCase());
                setErrors((prev) => ({ ...prev, vendorGstin: '' }));
              }}
              aria-invalid={Boolean(errors['vendorGstin']) || gstinLooksWrong}
              className="font-mono uppercase"
            />
            {gstinState ? (
              <span className="text-xs text-text-muted" data-testid="gstin-state">
                {t('expenses:entry.vendorStateFromGstin', {
                  state: stateName(t, gstinState),
                })}
              </span>
            ) : null}
          </Field>
        ) : null}
        {needsVendorState ? (
          <Field label={t('expenses:entry.vendorState')} error={fieldError(errors['vendorStateCode'])} id={`${baseId}-vstate`}>
            <Select
              id={`${baseId}-vstate`}
              options={posOptions}
              value={vendorStateCode}
              placeholder={t('expenses:entry.pickState')}
              disabled={disabled}
              onValueChange={setVendorStateCode}
              aria-invalid={Boolean(errors['vendorStateCode'])}
            />
            <span className="text-xs text-text-muted">{t('expenses:entry.vendorStateHint')}</span>
          </Field>
        ) : null}
        {template ? null : (
          <>
            <Field label={t('expenses:entry.vendorBillNumber')} error={fieldError(errors['vendorBillNumber'])} id={`${baseId}-vbn`}>
              <Input
                id={`${baseId}-vbn`}
                value={vendorBillNumber}
                maxLength={40}
                autoComplete="off"
                disabled={disabled}
                onChange={(e) => {
                  clearLow('vendorBillNumber');
                  setVendorBillNumber(e.target.value);
                  setErrors((prev) => ({ ...prev, vendorBillNumber: '' }));
                }}
                aria-invalid={Boolean(errors['vendorBillNumber'])}
                className={lowClass('vendorBillNumber')}
              />
              <CheckThis on={lowFields.has('vendorBillNumber')} />
            </Field>
            <Field label={t('expenses:entry.vendorBillDate')} error={fieldError(errors['vendorBillDate'])} id={`${baseId}-vbd`}>
              <Input
                id={`${baseId}-vbd`}
                type="date"
                value={vendorBillDate}
                max={date}
                disabled={disabled}
                onChange={(e) => {
                  clearLow('vendorBillDate');
                  setBillDateTouched(true);
                  setVendorBillDate(e.target.value);
                }}
                aria-invalid={Boolean(errors['vendorBillDate'])}
                className={lowClass('vendorBillDate')}
              />
              <CheckThis on={lowFields.has('vendorBillDate')} />
            </Field>
          </>
        )}
      </div>
      </SectionCard>

      <SectionCard title={t('expenses:entry.section.lines')} description={t('expenses:entry.section.linesHint')} className="overflow-hidden" bodyClassName="p-0 [container-type:inline-size]">
        <div role="table" aria-label={t('expenses:entry.grid.label')} className="flex flex-col" onKeyDown={onGridKeyDown}>
          <div role="row" className={`hidden gap-2 rounded-t-md bg-header px-3 py-2 text-sm font-semibold text-header-foreground [@container_(min-width:62rem)]:grid ${COLUMNS}`}>
            <span role="columnheader" className="text-center">
              {t('expenses:entry.grid.number')}
            </span>
            <span role="columnheader">{t('expenses:entry.grid.category')}</span>
            <span role="columnheader">{t('expenses:entry.grid.description')}</span>
            <span role="columnheader" className="text-right">
              {t('expenses:entry.grid.amount')}
            </span>
            <span role="columnheader">{t('expenses:entry.grid.gst')}</span>
            <span role="columnheader">{t('expenses:entry.grid.itc')}</span>
            <span role="columnheader">{t('expenses:entry.grid.rcm')}</span>
            <span role="columnheader" className="text-right">
              {t('expenses:entry.grid.total')}
            </span>
            <span role="columnheader">
              <span className="sr-only">{t('expenses:entry.grid.actions')}</span>
            </span>
          </div>
          {lines.map((line, row) => {
            const n = row + 1;
            const categoryError = fieldError(errors[`lines.${row}.categoryId`]);
            const amountError = fieldError(errors[`lines.${row}.amount`]);
            const gstError = errors[`lines.${row}.taxRateId`] ? (fieldError(errors[`lines.${row}.taxRateId`]) ?? undefined) : undefined;
            const result = live && live.rowIndex.has(row) ? live.result.lines[live.rowIndex.get(row) as number] : undefined;
            const category = categories.find((c) => c.id === line.categoryId);
            const noGst = line.taxRateId === '';
            const rcm = recipientRegistered && !noGst && line.reverseCharge;
            return (
              <div
                key={line.key}
                role="row"
                data-row={row}
                className={`grid animate-in grid-cols-2 gap-x-2 gap-y-1.5 border-b border-border px-3 py-2 duration-fast fade-in [@container_(min-width:62rem)]:items-start [@container_(min-width:62rem)]:py-1.5 ${COLUMNS}`}
              >
                <div className="col-span-2 flex items-center justify-between [@container_(min-width:62rem)]:hidden">
                  <span className="text-xs font-medium text-text-muted">{t('expenses:entry.grid.lineN', { n })}</span>
                  <RemoveButton disabled={disabled} onClick={() => removeLine(row)} label={t('expenses:entry.grid.removeLine', { n })} />
                </div>
                <span role="cell" className="hidden h-8 items-center justify-center text-xs tabular-nums text-text-subtle [@container_(min-width:62rem)]:flex">
                  {n}
                </span>
                <div role="cell" className="col-span-2 flex flex-col gap-0.5 [@container_(min-width:62rem)]:col-span-1">
                  <span className="text-xs text-text-muted [@container_(min-width:62rem)]:sr-only">{t('expenses:entry.grid.category')}</span>
                  <Combobox
                    id={cellId(baseId, row, 'category')}
                    options={categoryOptions}
                    value={line.categoryId || null}
                    onValueChange={(id) => pickCategory(row, id)}
                    placeholder={t('expenses:entry.grid.pickCategory')}
                    emptyText={t('expenses:entry.grid.noCategories')}
                    inputClassName={CELL}
                    autoSelect
                    openOnFocus={false}
                    disabled={disabled}
                    aria-label={t('expenses:entry.grid.categoryOf', { n })}
                    aria-invalid={Boolean(categoryError)}
                  />
                  {categoryError ? <span className="text-xs text-danger">{categoryError}</span> : null}
                  {category && !category.usable && category.reason ? (
                    <span className="text-xs text-danger" data-testid={`category-reason-${row}`}>
                      {t(`expenses:entry.categoryReason.${category.reason}`)}
                    </span>
                  ) : null}
                </div>
                <div role="cell" className="col-span-2 flex flex-col gap-0.5 [@container_(min-width:62rem)]:col-span-1">
                  <span className="text-xs text-text-muted [@container_(min-width:62rem)]:sr-only">{t('expenses:entry.grid.description')}</span>
                  <Input
                    id={cellId(baseId, row, 'description')}
                    value={line.description}
                    maxLength={500}
                    disabled={disabled}
                    autoComplete="off"
                    placeholder={t('expenses:entry.grid.description')}
                    onChange={(e) => setLine(row, { description: e.target.value })}
                    aria-label={t('expenses:entry.grid.descriptionOf', { n })}
                    className={CELL}
                  />
                </div>
                <div role="cell" className="flex flex-col gap-0.5">
                  <span className="text-xs text-text-muted [@container_(min-width:62rem)]:sr-only">{t('expenses:entry.grid.amount')}</span>
                  <DecimalField
                    id={cellId(baseId, row, 'amount')}
                    value={line.amount}
                    onChange={(amount) => {
                      if (row === 0) clearLow('amount');
                      setLine(row, { amount });
                      setErrors((e) => ({ ...e, [`lines.${row}.amount`]: '' }));
                    }}
                    maxDp={2}
                    preview={() => null}
                    disabled={disabled}
                    className={`${CELL} ${row === 0 ? lowClass('amount') : ''}`}
                    aria-label={t('expenses:entry.grid.amountOf', { n })}
                    aria-invalid={Boolean(amountError)}
                  />
                  {row === 0 ? <CheckThis on={lowFields.has('amount')} /> : null}
                  {amountError ? <span className="text-xs text-danger">{amountError}</span> : null}
                </div>
                <div role="cell" className="flex flex-col gap-0.5">
                  <span className="text-xs text-text-muted [@container_(min-width:62rem)]:sr-only">{t('expenses:entry.grid.gst')}</span>
                  <Select
                    id={cellId(baseId, row, 'gst')}
                    options={rateOptionsFor(line.taxRateId)}
                    value={line.taxRateId || NO_GST}
                    disabled={disabled}
                    onValueChange={(v) => {
                      if (row === 0) {
                        clearLow('taxRateId');
                        setImpliedRate(false);
                      }
                      setErrors((e) => ({
                        ...e,
                        [`lines.${row}.taxRateId`]: '',
                      }));
                      setLine(row, v === NO_GST ? { taxRateId: '', reverseCharge: false } : { taxRateId: v });
                    }}
                    aria-label={t('expenses:entry.grid.gstOf', { n })}
                    aria-invalid={Boolean(gstError)}
                    className={`${CELL} ${row === 0 ? lowClass('taxRateId') : ''}`}
                  />
                  {row === 0 ? <CheckThis on={lowFields.has('taxRateId')} /> : null}
                  {row === 0 && impliedRate ? <span className="text-xs text-text-muted">{t('expenses:receipts.prefill.impliedRate')}</span> : null}
                  {gstError ? (
                    <span className="text-xs text-danger" role="alert">
                      {t('expenses:entry.grid.gstRequired')}
                    </span>
                  ) : null}
                </div>
                <div role="cell" className="flex flex-col gap-0.5">
                  <span className="text-xs text-text-muted [@container_(min-width:62rem)]:sr-only">{t('expenses:entry.grid.itc')}</span>
                  <Select
                    id={cellId(baseId, row, 'itc')}
                    options={itcOptions}
                    value={line.itc}
                    disabled={itcDisabled}
                    onValueChange={(v) =>
                      setLine(row, {
                        itc: ITC_VALUES.find((o) => o === v) ?? 'eligible',
                      })
                    }
                    aria-label={t('expenses:entry.grid.itcOf', { n })}
                    className={CELL}
                  />
                  {!recipientRegistered && recipientKnown ? <span className="text-xs text-text-muted">{t('expenses:entry.grid.itcNoGstin')}</span> : null}
                </div>
                <div role="cell" className="flex flex-col gap-0.5">
                  <span className="text-xs text-text-muted [@container_(min-width:62rem)]:sr-only">{t('expenses:entry.grid.rcm')}</span>
                  <label className="flex h-8 items-center gap-1.5 text-sm text-text">
                    <input
                      id={cellId(baseId, row, 'rcm')}
                      type="checkbox"
                      checked={rcm}
                      disabled={itcDisabled || noGst}
                      onChange={(e) => setLine(row, { reverseCharge: e.target.checked })}
                      aria-label={t('expenses:entry.grid.rcmOf', { n })}
                      className="h-4 w-4 accent-primary"
                    />
                    <span className="[@container_(min-width:62rem)]:sr-only">{t('expenses:entry.grid.rcmShort')}</span>
                  </label>
                  {noGst && recipientRegistered ? <span className="text-xs text-text-muted [@container_(min-width:62rem)]:sr-only">{t('expenses:entry.grid.rcmNoGst')}</span> : null}
                </div>
                <div role="cell" className="col-span-2 flex flex-col items-end gap-0.5 text-right tabular-nums [@container_(min-width:62rem)]:col-span-1" data-testid={`line-amount-${row}`}>
                  <span className="text-xs text-text-muted [@container_(min-width:62rem)]:sr-only">{t('expenses:entry.grid.total')}</span>
                  {result ? (
                    <>
                      <span className="text-sm font-medium text-text">{formatMoney(result.lineTotal)}</span>
                      <span className="text-xs text-text-muted">
                        {t('expenses:entry.grid.taxable')} {formatMoney(result.taxableAmount)}
                      </span>
                      <span className="text-xs text-text-muted">
                        {t('expenses:entry.grid.tax')} {formatMoney(result.lineTax)}
                      </span>
                      {rcm ? <RcmBadge /> : null}
                    </>
                  ) : (
                    <span aria-hidden="true" className="flex h-8 items-center text-text-subtle">
                      —
                    </span>
                  )}
                </div>
                <div role="cell" className="hidden [@container_(min-width:62rem)]:flex [@container_(min-width:62rem)]:h-8 [@container_(min-width:62rem)]:items-center">
                  <RemoveButton disabled={disabled} onClick={() => removeLine(row)} label={t('expenses:entry.grid.removeLine', { n })} />
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={addLine}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {t('expenses:entry.addLine')}
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={itcDisabled} aria-pressed={allRcm} onClick={toggleAllRcm}>
              <Repeat aria-hidden="true" className="h-4 w-4" />
              {allRcm ? t('expenses:entry.rcmAllOff') : t('expenses:entry.rcmAll')}
            </Button>
            {unusableCount > 0 && canFixCategories && !reviewer ? (
              <Link to="/masters/expense-categories" className={LINK_CLASS}>
                {t('expenses:entry.fixCategories')}
              </Link>
            ) : null}
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => setHelpOpen(true)}>
            <Keyboard aria-hidden="true" className="h-4 w-4" />
            {t('expenses:entry.shortcutsButton')}
          </Button>
        </div>
      </SectionCard>
      {errors['lines'] ? <p className="text-sm text-danger">{fieldError(errors['lines'])}</p> : null}

      <SectionCard title={t('expenses:entry.section.tax')} description={t('expenses:entry.section.taxHint')}>
        <div className="grid gap-4 [@container_(min-width:34rem)]:grid-cols-2">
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
              {t('expenses:entry.pricesIncludeTax')}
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
              {t('expenses:entry.roundOff')}
            </label>
          </div>
          <Field label={t('expenses:entry.placeOfSupply')} error={fieldError(errors['placeOfSupply'])} id={`${baseId}-pos`}>
            <Select
              id={`${baseId}-pos`}
              options={posOptions}
              value={placeOfSupply}
              placeholder={t('expenses:entry.pickState')}
              disabled={disabled}
              onValueChange={(v) => {
                setPosTouched(true);
                setPlaceOfSupply(v);
              }}
              aria-invalid={Boolean(errors['placeOfSupply'])}
            />
            {interState ? (
              <span className="text-xs font-medium text-info" data-testid="inter-state-hint">
                {t('expenses:entry.interState')}
              </span>
            ) : vendorState && placeOfSupply ? (
              <span className="text-xs text-text-muted">{t('expenses:entry.intraState')}</span>
            ) : null}
          </Field>
        </div>
      </SectionCard>

      <div className="flex flex-col-reverse gap-3">
        <p className="text-xs text-text-subtle">{t('expenses:entry.shortcuts')}</p>
        {live ? (
          <ExpenseTotalsPanel
            totals={live.result.totals}
            regime={live.result.regime}
            stateHalfLabel={live.result.stateHalfLabel}
            breakup={live.result.breakup}
            paymentMode={activePaymentMode}
            live
          />
        ) : serverTotals && doc ? (
          <ExpenseTotalsPanel totals={serverTotals} regime={doc.taxRegime} stateHalfLabel={doc.stateHalfLabel} breakup={doc.breakup} paymentMode={doc.paymentMode} />
        ) : (
          <div className="rounded-lg border border-border bg-surface p-5 text-sm text-text-muted shadow-card" data-testid="expense-totals-empty">
            {t('expenses:totals.empty')}
          </div>
        )}
      </div>

      <SectionCard title={t('expenses:entry.section.notes')}>
        <div className="grid gap-4 [@container_(min-width:34rem)]:grid-cols-2">
          <Field label={askedFor(t('expenses:entry.reference'), rules.referenceRequired)} id={`${baseId}-ref`}>
            <Input id={`${baseId}-ref`} value={reference} maxLength={60} autoComplete="off" disabled={disabled} onChange={(e) => setReference(e.target.value)} />
            <span className="text-xs text-text-muted">{t('expenses:entry.referenceHint')}</span>
          </Field>
          <Field label={askedFor(t('expenses:entry.notes'), rules.narrationRequired)} id={`${baseId}-notes`}>
            <Textarea {...narrationProps(rules)} id={`${baseId}-notes`} value={notes} maxLength={2000} rows={3} disabled={disabled} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          {costCentres.length > 0 || costCentreId ? (
            <Field label={t('expenses:entry.costCentre')} id={`${baseId}-centre`} {...(errors['costCentreId'] ? { error: fieldError(errors['costCentreId']) } : {})}>
              <Select
                id={`${baseId}-centre`}
                value={costCentreId || 'none'}
                disabled={disabled}
                onValueChange={(v) => {
                  setCostCentreId(v === 'none' ? '' : v);
                  setErrors((prev) => ({ ...prev, costCentreId: '' }));
                }}
                options={[
                  { value: 'none', label: t('expenses:entry.noCostCentre') },
                  ...(costCentreId && !costCentres.some((c) => c.id === costCentreId)
                    ? [{ value: costCentreId, label: doc?.costCentre?.name ?? t('expenses:entry.inactiveCostCentre') }]
                    : []),
                  ...costCentres.map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
              <span className="text-xs text-text-muted">{t('expenses:entry.costCentreHint')}</span>
            </Field>
          ) : null}
        
        </div>
      </SectionCard>

      {readFrom ? (
        <ReadFromReceiptBox
          extraction={readFrom}
          live={
            live
              ? {
                  cgst: live.result.totals.cgstTotal,
                  sgst: live.result.totals.sgstTotal,
                  igst: live.result.totals.igstTotal,
                  total: live.result.totals.grandTotal,
                }
              : null
          }
        />
      ) : null}

      {template ? null : (
        <FormActions
          className="rounded-lg border [&_button]:whitespace-nowrap [&>div]:flex-wrap sm:[&>div:last-child]:justify-end"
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
                  {reviewer ? t('expenses:entry.saveCorrection') : t('expenses:entry.saveDraft')}
                </Button>
</SaveTip>
              ) : null}
              {submitAllowed ? (
                <SaveTip action="submit">
<Button type="button" variant={postAllowed ? 'outline' : 'primary'} loading={busy} onClick={() => void saveAndSubmit()}>
                  {t('expenses:entry.saveAndSubmit')}
                </Button>
</SaveTip>
              ) : null}
              {postAllowed ? (
                <SaveTip action="post">
<Button type="button" loading={busy} onClick={() => void saveAndPost()}>
                  {t('expenses:entry.saveAndPost')}
                </Button>
</SaveTip>
              ) : null}
            </>
          }
        />
      )}
    </div>
  );

  return (
    <>
      <div onKeyDown={onFormKeyDown}>
        {receiptRegion ? (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]" data-testid="receipt-region-layout">
            {form}
            <aside aria-label={t('expenses:entry.receiptRegion')} className="order-first min-w-0 lg:order-none lg:self-stretch">
              {receiptRegion}
            </aside>
          </div>
        ) : (
          form
        )}
      </div>

      <ExpenseEntryShortcutSheet open={helpOpen} onOpenChange={setHelpOpen} />

      <Dialog open={newSupplierOpen} onOpenChange={setNewSupplierOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto pb-0">
          <DialogHeader>
            <DialogTitle>{t('expenses:entry.newSupplier')}</DialogTitle>
            <DialogDescription>{t('expenses:entry.newSupplierBody')}</DialogDescription>
          </DialogHeader>
          <PartyForm
            mode="create"
            defaultPartyType="supplier"
            onSaved={(party) => {
              setNewSupplierOpen(false);
              pickVendor({
                party: {
                  id: party.id,
                  name: party.name,
                  gstin: party.gstin,
                  stateCode: party.stateCode,
                  creditDays: party.creditDays,
                },
                typedName: '',
              });
            }}
            onCancel={() => setNewSupplierOpen(false)}
          />
        </DialogContent>
      </Dialog>

      {postTarget ? (
        <PostExpenseDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              const saved = postTarget;
              setPostTarget(null);
              // Closed without posting: the draft is saved; take the user to it.
              if (!dialogFinished.current) onDone(saved.expense, 'draft', { warnings: saved.warnings });
            }
          }}
          expense={postTarget.expense}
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
              if (!dialogFinished.current)
                onDone(target.saved.expense, 'draft', {
                  warnings: target.saved.warnings,
                });
            }
          }}
          reviewer={submitTarget.reviewer}
          onConfirm={() => submitSaved(submitTarget.saved, submitTarget.reviewer)}
        />
      ) : null}
    </>
  );
}

/** The small "Check this" hint under a field the receipt reader was unsure of. */
function CheckThis({ on }: { on: boolean }) {
  const { t } = useExpensesTranslation();
  return on ? (
    <span className="text-xs text-warning" data-testid="check-this">
      {t('expenses:receipts.prefill.checkThis')}
    </span>
  ) : null;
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

export const ExpenseEntry = withLeaveGuard(ExpenseEntryForm);
