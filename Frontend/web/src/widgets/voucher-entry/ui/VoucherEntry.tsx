import type { VoucherDetailView, VoucherType, VoucherWriteView } from '@books/shared';
import { Keyboard } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';

import { EntryGrid } from './EntryGrid.js';
import { ShortcutSheet } from './ShortcutSheet.js';
import { TotalsBar } from './TotalsBar.js';
import { askedFor, narrationProps, useEntryRules, usePrintAfterSave } from '../../../entities/company-settings/index.js';
import { useCostCentreOptions } from '../../../entities/cost-centre/index.js';
import type { LedgerOption } from '../../../entities/ledger/index.js';
import { buildLedgerGroupIndex, useAllLedgerGroups } from '../../../entities/ledger-group/index.js';
import {
  MANUAL_VOUCHER_DOCUMENT,
  isReviewConflict,
  useFetchReviewStatus,
  useReviewStatus,
  useReviewerName,
} from '../../../entities/review-item/index.js';
import { MANUAL_TYPES, VoucherTypeBadge, isManualType } from '../../../entities/voucher/index.js';
import type { JournalPrefill } from '../../../entities/voucher/index.js';
import { useCreateVoucher } from '../../../features/create-voucher/index.js';
import { EditReasonDialog, useUpdateVoucher } from '../../../features/edit-voucher/index.js';
import { PostVoucherDialog, usePostDraft } from '../../../features/post-voucher/index.js';
import { SubmitForReviewDialog, useNewEntryIntent, useSubmitForReview } from '../../../features/submit-for-review/index.js';
import { fetchVoucherPdf } from '../../../shared/api/printing.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { enumLabel, i18n, translateApiError, useFieldErrorText, useReviewTranslation } from '../../../shared/i18n/index.js';
import { todayIso } from '../../../shared/lib/dates.js';
import { isPositiveMoney } from '../../../shared/lib/money.js';
import { Alert, Button, ConfirmDialog, FormField, FormGrid, Input, Kbd, SegmentedControl, SaveTip } from '../../../shared/ui/index.js';
import { withLeaveGuard } from '../../../shared/ui/leaveGuard.js';
import {
  MAX_ENTRY_LINES,
  balancingAmount,
  blankEntry,
  blankLine,
  buildEntry,
  cellId,
  computeTotals,
  hasPositiveAmount,
  entrySnapshot,
  isBlankLine,
  mapServerError,
  validateEntry,
  prefillToEntry,
  voucherToEntry,
} from '../model/entryForm.js';
import type { AmountColumn, BuiltEntry, CellColumn, EntryProblem, EntryValues } from '../model/entryForm.js';

export type EntryOutcome = 'draft' | 'posted' | 'edited' | 'submitted';

/** What the page needs to say after a save that went on to review. */
export interface EntryDoneExtra {
  /** Submitted: the reviewer's name (the firm or "your approvers"). */
  reviewer?: string | undefined;
  /** The draft was saved but the submission failed; the draft stays (T-1002 D9). */
  submitError?: string | undefined;
}

export interface VoucherEntryProps {
  mode: 'create' | 'edit';
  /** The type being entered (create) or the voucher's own type (edit). */
  type: VoucherType;
  /** Create mode only: the type was switched. */
  onTypeChange?: ((type: VoucherType) => void) | undefined;
  /** Edit mode only: the voucher being edited, as loaded. */
  voucher?: VoucherDetailView | undefined;
  /** A save succeeded. The page leaves the form. */
  onDone: (result: VoucherWriteView, outcome: EntryOutcome, extra?: EntryDoneExtra) => void;
  onCancel: () => void;
  /** Edit mode: the voucher changed under us, reload it. */
  onReload?: (() => void) | undefined;
  /**
   * Who is entering (T-1102 D6). `author` (the default) is the existing behaviour. `reviewer` is the
   * practice accountant correcting a client's submitted entry before approving it: Save only (no
   * "Save and post", no submit, no reason dialog), and every call goes to `companyId`. What the
   * reviewer may do is the server's call (the page only offers this when `editMode = 'reviewer'`).
   */
  role?: 'author' | 'reviewer' | undefined;
  /** The client the voucher belongs to; required for the reviewer role, never typed in (it comes from the queue row). */
  companyId?: string | undefined;
  /** Create mode only: starting values from another screen (T-4214), instead of a blank entry. */
  prefill?: JournalPrefill | undefined;
  /** Create mode only: the entry is a memo (T-6504). It is handed to the page and never becomes a voucher here. */
  onSaveMemo?: ((body: BuiltEntry['body']) => Promise<void>) | undefined;
  /** After `onSaveMemo`: the page leaves the form. */
  onSaved?: (() => void) | undefined;
}

const COLUMN_BY_SUFFIX: CellColumn[] = ['ledger', 'debit', 'credit', 'narration'];

function columnOf(id: string): CellColumn | null {
  return COLUMN_BY_SUFFIX.find((c) => id.endsWith(`-${c}`)) ?? null;
}

function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) {
    // Amount and date cells never hold a "?", so the help key still works there.
    return target.inputMode !== 'decimal' && !['button', 'checkbox', 'radio', 'date'].includes(target.type);
  }
  return target.isContentEditable;
}

/** The server's wording for one type rule, or null when this build has none for it. */
function ruleText(rule: string): string | null {
  const key = `accounting:typeRule.${rule}`;
  return i18n.exists(key) ? i18n.t(key as never) : null;
}

/**
 * Keyboard-first voucher entry (T-0805 D1-D7): a header, a dense line grid, live exact totals
 * and the save actions. Draft versus post follows the permissions: anyone who may create can
 * save a draft; only `accounting.approve` holders see "Save and post" (behind a confirmation).
 * Editing a posted voucher asks for a reason. Server problems land on the grid cell they name.
 */
function VoucherEntryForm({ mode, type, onTypeChange, voucher, onDone, onCancel, onReload, role = 'author', companyId, prefill, onSaveMemo, onSaved }: VoucherEntryProps) {
  const reviewer = role === 'reviewer';
  const rules = useEntryRules('manual_voucher', !reviewer);
  const printAfterSave = usePrintAfterSave('manual_voucher', 'accounting.print', !reviewer);
  const { t } = useReviewTranslation();
  const fieldError = useFieldErrorText();
  const baseId = useId();
  const editingPosted = !reviewer && mode === 'edit' && voucher?.status === 'posted';

  const canCreate = usePermission('accounting.create');
  const canEdit = usePermission('accounting.edit');
  const canApprove = usePermission('accounting.approve');

  // What the server offers (T-1005 D1). A new entry has no draft to ask about yet, so its button
  // follows a hint and the saved draft is checked before anything is submitted or posted.
  const editingDraft = !reviewer && mode === 'edit' && voucher?.status === 'draft';
  const reviewStatus = useReviewStatus(MANUAL_VOUCHER_DOCUMENT, voucher?.id ?? null, editingDraft);
  const newIntent = useNewEntryIntent();
  const caps = reviewStatus.data?.capabilities;
  // Under review (no edit mode) the form is read-only; while the answer loads it stays editable and the server decides.
  const reviewAllowsEdit = !editingDraft || caps === undefined || caps.editMode !== null;
  const intent =
    onSaveMemo
      ? 'draft'
      : mode === 'create'
      ? newIntent
      : !editingDraft || !caps
        ? 'draft'
        : caps.directPostAllowed && canApprove
          ? 'post'
          : caps.canSubmit
            ? 'submit'
            : 'draft';
  const resubmitting = reviewStatus.data?.item?.state === 'returned';
  const draftAllowed = reviewer
    ? mode === 'edit' && voucher?.status === 'draft'
    : mode === 'create'
      ? canCreate || (Boolean(onSaveMemo) && canEdit)
      : voucher?.status === 'draft' && canEdit && reviewAllowsEdit;
  const postAllowed = !reviewer && draftAllowed && canApprove && intent === 'post';
  const submitAllowed = !reviewer && draftAllowed && intent === 'submit';
  const editPostedAllowed = editingPosted && canEdit && canApprove;
  const mayChange = draftAllowed || editPostedAllowed;

  const costCentres = useCostCentreOptions(companyId);
  const { groups } = useAllLedgerGroups(companyId);
  const groupIndex = useMemo(() => buildLedgerGroupIndex(groups), [groups]);
  const groupNameOf = useCallback((groupId: string) => groupIndex.get(groupId)?.name ?? '', [groupIndex]);

  const form = useForm<EntryValues>({
    defaultValues: mode === 'edit' && voucher ? voucherToEntry(voucher) : mode === 'create' && prefill ? prefillToEntry(prefill) : blankEntry(todayIso()),
  });
  const { control, getValues, setValue, register } = form;
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });
  const watched = useWatch({ control }) as EntryValues;
  const lines = useMemo(() => watched.lines ?? [], [watched.lines]);
  const date = watched.date ?? '';
  const initialSnapshot = useRef(entrySnapshot(getValues()));
  // Dirty means "differs from what was loaded", so the blank row appended at mount does not count.
  const changed = entrySnapshot(watched) !== initialSnapshot.current;

  const totals = useMemo(() => computeTotals(lines), [lines]);
  const started = lines.some(hasPositiveAmount);
  const filled = lines.filter((l) => !isBlankLine(l)).length;

  const create = useCreateVoucher();
  const update = useUpdateVoucher(companyId);
  const postDraft = usePostDraft();
  const submitMutation = useSubmitForReview();
  const fetchStatus = useFetchReviewStatus();
  const reviewerName = useReviewerName();
  const [submitTarget, setSubmitTarget] = useState<{ saved: VoucherWriteView; reviewer: string } | null>(null);
  const submitFinished = useRef(false);
  const version = useRef(voucher?.version ?? 0);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [postOpen, setPostOpen] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);

  const canSubmit = mayChange && !busy && totals.balanced && filled >= 2;

  // A new voucher starts on the date field; Enter there goes straight to the first ledger.
  useEffect(() => {
    if (mode === 'create') document.getElementById(`${baseId}-h-date`)?.focus();
  }, [mode, baseId]);

  // A new empty row appears when the last row gets an amount (D1), up to the line limit.
  useEffect(() => {
    const last = lines[lines.length - 1];
    if (last && lines.length < MAX_ENTRY_LINES && hasPositiveAmount(last)) {
      append(blankLine(), { shouldFocus: false });
    }
  }, [lines, append]);

  const focusCell = useCallback(
    (row: number, column: CellColumn) => {
      // The cell may be a row React has not drawn yet (just added), so look again for a few frames.
      let attempts = 0;
      const tryFocus = () => {
        const el = document.getElementById(cellId(baseId, row, column));
        if (el instanceof HTMLInputElement) {
          el.focus();
          el.select();
        } else if (attempts++ < 12) {
          requestAnimationFrame(tryFocus);
        }
      };
      requestAnimationFrame(tryFocus);
    },
    [baseId],
  );

  function clearError(...paths: string[]) {
    setErrors((prev) => {
      if (!paths.some((p) => p in prev)) return prev;
      const next = { ...prev };
      for (const p of paths) delete next[p];
      return next;
    });
  }

  function setLedger(row: number, ledger: LedgerOption | null) {
    setValue(`lines.${row}.ledger`, ledger, { shouldDirty: true });
    clearError(`lines.${row}.ledger`);
  }

  function setAmount(row: number, column: AmountColumn, value: string) {
    setValue(`lines.${row}.${column}`, value, { shouldDirty: true });
    const other: AmountColumn = column === 'debit' ? 'credit' : 'debit';
    // One side per line: a positive amount here empties the other side of the same line.
    if (value !== '' && isPositiveMoney(value)) setValue(`lines.${row}.${other}`, '', { shouldDirty: true });
    clearError(`lines.${row}.debit`, `lines.${row}.credit`);
  }

  function setNarration(row: number, value: string) {
    setValue(`lines.${row}.narration`, value, { shouldDirty: true });
    clearError(`lines.${row}.narration`);
  }

  function setCostCentre(row: number, id: string) {
    setValue(`lines.${row}.costCentreId`, id, { shouldDirty: true });
    clearError(`lines.${row}.costCentreId`);
  }

  function fillBalance(row: number, column: AmountColumn) {
    const amount = balancingAmount(getValues('lines'), row, column);
    if (amount === null) return;
    setAmount(row, column, amount);
  }

  function addRow(focus: boolean) {
    if (getValues('lines').length >= MAX_ENTRY_LINES) return;
    const row = getValues('lines').length;
    append(blankLine(), { shouldFocus: false });
    if (focus) focusCell(row, 'ledger');
  }

  function removeRow(row: number) {
    if (row < 0) return;
    const current = getValues('lines');
    if (row >= current.length) return;
    // Two lines is the least an entry can have: below that, removing only empties the row.
    if (current.length <= 2) {
      setValue(`lines.${row}`, blankLine(), { shouldDirty: true });
    } else {
      remove(row);
    }
    setErrors({});
    focusCell(Math.min(row, Math.max(0, current.length - 2)), 'ledger');
  }

  function applyProblems(problems: EntryProblem[]) {
    const next: Record<string, string> = {};
    for (const p of problems) next[p.path] = p.token;
    setErrors(next);
    const first = problems[0];
    if (!first) return;
    const match = /^lines\.(\d+)\.(ledger|debit|credit|narration)$/.exec(first.path);
    if (match) focusCell(Number(match[1]), match[2] as CellColumn);
    else document.getElementById(`${baseId}-h-${first.path}`)?.focus();
  }

  /** Validates the grid; returns the request body or null after showing what is wrong. */
  function prepare(): BuiltEntry | null {
    setBanner(null);
    setStale(false);
    setErrors({});
    const values = getValues();
    const built = buildEntry(values);
    const problems = validateEntry(values, built);
    if (problems.length > 0) {
      applyProblems(problems);
      return null;
    }
    return built;
  }

  function showServerError(error: unknown, built: BuiltEntry) {
    const mapped = mapServerError(error, built, ruleText);
    applyProblems(mapped.problems);
    setBanner(mapped.banner);
    setStale(mapped.stale);
  }

  async function saveDraft() {
    if (!canSubmit || !draftAllowed) return;
    const built = prepare();
    if (!built) return;
    setBusy(true);
    try {
      if (onSaveMemo) {
        await onSaveMemo(built.body);
        onSaved?.();
      } else if (mode === 'create') {
        const result = await create.mutateAsync({ ...built.body, type: type as 'journal', post: false });
        onDone(result, 'draft');
      } else if (voucher) {
        const result = await update.mutateAsync({ id: voucher.id, body: { ...built.body, expectedVersion: version.current } });
        version.current = result.version;
        onDone(result, 'draft');
      }
    } catch (error) {
      showServerError(error, built);
    } finally {
      setBusy(false);
    }
  }

  async function confirmPost() {
    const built = prepare();
    if (!built) return;
    setBusy(true);
    try {
      if (mode === 'create') {
        const result = await create.mutateAsync({ ...built.body, type: type as 'journal', post: true });
        printAfterSave(() => fetchVoucherPdf(result.id));
        onDone(result, 'posted');
      } else if (voucher) {
        // A draft: save the edits, then post that version.
        const saved = await update.mutateAsync({ id: voucher.id, body: { ...built.body, expectedVersion: version.current } });
        version.current = saved.version;
        const posted = await postDraft.mutateAsync({ id: voucher.id, expectedVersion: saved.version });
        printAfterSave(() => fetchVoucherPdf(posted.id));
        onDone(posted, 'posted');
      }
    } catch (error) {
      showServerError(error, built);
    } finally {
      setBusy(false);
    }
  }

  /** Saves the draft, asks the server what a submission would do, then confirms with the real reviewer's name. */
  async function saveAndSubmit() {
    if (!canSubmit || !submitAllowed) return;
    const built = prepare();
    if (!built) return;
    setBusy(true);
    let saved: VoucherWriteView | null = null;
    try {
      if (mode === 'create') {
        saved = await create.mutateAsync({ ...built.body, type: type as 'journal', post: false });
      } else if (voucher) {
        saved = await update.mutateAsync({ id: voucher.id, body: { ...built.body, expectedVersion: version.current } });
        version.current = saved.version;
      }
    } catch (error) {
      showServerError(error, built);
      setBusy(false);
      return;
    }
    if (!saved) {
      setBusy(false);
      return;
    }
    try {
      const status = await fetchStatus(MANUAL_VOUCHER_DOCUMENT, saved.id);
      if (!status.capabilities.canSubmit) {
        onDone(saved, 'draft');
        return;
      }
      submitFinished.current = false;
      setSubmitTarget({ saved, reviewer: reviewerName.ofStatus(status) });
    } catch (error) {
      onDone(saved, 'draft', { submitError: translateApiError(error) });
    } finally {
      setBusy(false);
    }
  }

  async function confirmSubmit() {
    if (!submitTarget) return;
    const { saved, reviewer } = submitTarget;
    submitFinished.current = true;
    try {
      await submitMutation.mutateAsync({ documentType: MANUAL_VOUCHER_DOCUMENT, documentId: saved.id, documentVersion: saved.version });
      onDone(saved, 'submitted', { reviewer });
    } catch (error) {
      // The draft stays; the voucher page shows it with the reason and the Submit button (T-1002 D9).
      onDone(saved, 'draft', { submitError: isReviewConflict(error) ? t('review:conflict') : translateApiError(error) });
    }
  }

  async function submitEdit(reason: string) {
    if (!voucher) return;
    const built = prepare();
    if (!built) throw new Error('invalid');
    setBusy(true);
    try {
      const result = await update.mutateAsync({
        id: voucher.id,
        body: { ...built.body, expectedVersion: version.current, reason },
      });
      onDone(result, 'edited');
    } catch (error) {
      showServerError(error, built);
      throw error;
    } finally {
      setBusy(false);
    }
  }

  /** Ctrl+Enter and the primary button: post (a confirmation) or, on a posted voucher, save with a reason. */
  function primaryAction() {
    if (!canSubmit) return;
    if (editingPosted) {
      if (prepare()) setReasonOpen(true);
    } else if (postAllowed) {
      if (prepare()) setPostOpen(true);
    } else if (submitAllowed) {
      void saveAndSubmit();
    } else {
      void saveDraft();
    }
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (!(event.target instanceof HTMLElement)) return;
    const target = event.target;
    // A dialog on top owns the keyboard (its own Enter, Escape and Ctrl+Enter).
    if (target.closest('[role="dialog"], [role="alertdialog"]')) return;
    const mod = event.ctrlKey || event.metaKey;
    const rowEl = target.closest<HTMLElement>('[data-row]');
    const row = rowEl ? Number(rowEl.dataset.row) : -1;

    if (mod && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (draftAllowed) void saveDraft();
      else primaryAction();
      return;
    }
    if (mod && event.key === 'Enter') {
      event.preventDefault();
      primaryAction();
      return;
    }
    if (event.altKey && event.code === 'KeyN') {
      event.preventDefault();
      addRow(true);
      return;
    }
    if (event.altKey && event.key === 'Backspace') {
      event.preventDefault();
      removeRow(row);
      return;
    }
    if (event.key === '?' && !isTextEntry(target)) {
      event.preventDefault();
      setHelpOpen(true);
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey && !mod) {
      if (target instanceof HTMLTextAreaElement || target instanceof HTMLButtonElement) return;
      const column = columnOf(target.id);
      if (rowEl && column === 'ledger') {
        // The ledger list may have just taken Enter to pick an option; either way the next stop is its amount.
        event.preventDefault();
        focusCell(row, 'debit');
      } else if (!event.defaultPrevented && rowEl && column) {
        event.preventDefault();
        focusCell(row + 1 < getValues('lines').length ? row + 1 : row, 'ledger');
      } else if (!event.defaultPrevented && target.id.startsWith(`${baseId}-h-`)) {
        event.preventDefault();
        focusCell(0, 'ledger');
      }
    }
  }

  // The shortcuts work wherever focus is on the page (not only inside the grid), so Ctrl+Enter still
  // works after a dialog closes and focus has nowhere to return to. The handler is read through a
  // ref so the listener is added once yet always sees the current state.
  const keyHandler = useRef(handleKeyDown);
  keyHandler.current = handleKeyDown;
  useEffect(() => {
    const listener = (event: KeyboardEvent) => keyHandler.current(event);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);

  const typeOptions = MANUAL_TYPES.map((value) => ({ value, label: enumLabel(t, 'voucherType', value) }));
  const headerDisabled = busy || !mayChange;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-4">
        {banner ? (
          <Alert
            tone="danger"
            title={banner}
            description={
              stale && onReload ? (
                <button
                  type="button"
                  onClick={onReload}
                  className="font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t('accounting:entry.reload')}
                </button>
              ) : undefined
            }
          />
        ) : null}
        {!mayChange ? <Alert tone="info" title={t('accounting:entry.readOnly')} /> : null}

        <section aria-label={t('accounting:entry.header.label')} className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4 shadow-card sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {mode === 'create' ? (
              <SegmentedControl
                aria-label={t('accounting:entry.field.type')}
                options={typeOptions}
                value={type}
                onValueChange={(next) => {
                  if (isManualType(next)) onTypeChange?.(next);
                }}
              />
            ) : (
              <VoucherTypeBadge type={type} />
            )}
            <Button type="button" variant="ghost" size="sm" onClick={() => setHelpOpen(true)}>
              <Keyboard aria-hidden="true" className="h-4 w-4" />
              {t('accounting:entry.shortcutsButton')}
              <Kbd className="ml-1">?</Kbd>
            </Button>
          </div>
          <p className="text-sm text-text-muted">{t(`accounting:entry.typeHint.${type as 'journal' | 'payment' | 'receipt' | 'contra'}`, { defaultValue: '' })}</p>
          <FormGrid columns={2} className="lg:grid-cols-4">
            <FormField label={t('accounting:entry.field.date')} required id={`${baseId}-h-date`} error={fieldError(errors.date) ?? ''}>
              <Input
                type="date"
                disabled={headerDisabled}
                value={date}
                onChange={(e) => {
                  setValue('date', e.target.value, { shouldDirty: true });
                  clearError('date');
                }}
              />
            </FormField>
            <FormField label={t('accounting:entry.field.number')} id={`${baseId}-h-number`}>
              <Input
                readOnly
                tabIndex={-1}
                value={mode === 'edit' && voucher?.number ? voucher.number : t('accounting:entry.field.numberPreview')}
                className="tabular-nums text-text-muted"
              />
            </FormField>
            <FormField label={askedFor(t('accounting:entry.field.reference'), rules.referenceRequired)} id={`${baseId}-h-reference`} error={fieldError(errors.reference) ?? ''}>
              <Input maxLength={100} disabled={headerDisabled} autoComplete="off" {...register('reference')} />
            </FormField>
            <FormField label={t('accounting:entry.field.referenceDate')} id={`${baseId}-h-referenceDate`} error={fieldError(errors.referenceDate) ?? ''}>
              <Input type="date" disabled={headerDisabled} {...register('referenceDate')} />
            </FormField>
            <FormField label={askedFor(t('accounting:entry.field.narration'), rules.narrationRequired)} id={`${baseId}-h-narration`} error={fieldError(errors.narration) ?? ''} className="md:col-span-2 lg:col-span-4">
              <Input {...narrationProps(rules)} maxLength={1000} disabled={headerDisabled} autoComplete="off" {...register('narration')} />
            </FormField>
          </FormGrid>
        </section>

        <section className="overflow-hidden rounded-lg border border-border bg-surface shadow-card">
          <EntryGrid
            baseId={baseId}
            lines={lines}
            rowKeys={fields.map((f) => f.id)}
            errors={errors}
            groupNameOf={groupNameOf}
            companyId={companyId}
            disabled={headerDisabled}
            onLedger={setLedger}
            onAmount={setAmount}
            onNarration={setNarration}
            costCentres={costCentres}
            onCostCentre={setCostCentre}
            onFillBalance={fillBalance}
            onRemove={removeRow}
          />
          <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2">
            <Button type="button" variant="ghost" size="sm" disabled={headerDisabled || lines.length >= MAX_ENTRY_LINES} onClick={() => addRow(true)}>
              {t('accounting:entry.grid.add')}
            </Button>
            <span className="hidden text-xs text-text-subtle sm:inline">{t('accounting:entry.grid.hint')}</span>
          </div>
        </section>

        <TotalsBar
          totals={totals}
          started={started}
          cancel={
            <Button type="button" variant="secondary" className="hidden sm:inline-flex" disabled={busy} onClick={() => (changed ? setDiscardOpen(true) : onCancel())}>
              {t('common:actions.cancel')}
            </Button>
          }
          actions={
            <>
              {editPostedAllowed ? (
                <Button type="button" loading={busy} disabled={!canSubmit} onClick={primaryAction}>
                  {t('accounting:entry.action.saveChanges')}
                </Button>
              ) : (
                <>
                  {draftAllowed ? (
                    <SaveTip action="draft">
<Button type="button" variant={postAllowed || submitAllowed ? 'outline' : 'primary'} loading={busy && !postOpen} disabled={!canSubmit} onClick={() => void saveDraft()}>
                      {onSaveMemo ? t('accounting:memo.save') : reviewer ? t('review:reviewScreen.edit.save') : t('accounting:entry.action.saveDraft')}
                    </Button>
</SaveTip>
                  ) : null}
                  {postAllowed ? (
                    <Button type="button" loading={busy && postOpen} disabled={!canSubmit} onClick={primaryAction}>
                      {t('accounting:entry.action.saveAndPost')}
                    </Button>
                  ) : null}
                  {submitAllowed ? (
                    <Button type="button" loading={busy} disabled={!canSubmit} onClick={primaryAction}>
                      {resubmitting ? t('review:entry.saveAndResubmit') : t('review:entry.saveAndSubmit')}
                    </Button>
                  ) : null}
                </>
              )}
            </>
          }
        />
      </div>

      <PostVoucherDialog open={postOpen} onOpenChange={setPostOpen} type={type} date={date} total={totals.debit} onConfirm={confirmPost} />
      <SubmitForReviewDialog
        open={submitTarget !== null}
        onOpenChange={(open) => {
          // Closing without confirming keeps the saved draft and goes to it.
          if (!open && submitTarget && !submitFinished.current) onDone(submitTarget.saved, 'draft');
          if (!open) setSubmitTarget(null);
        }}
        reviewer={submitTarget?.reviewer ?? ''}
        onConfirm={confirmSubmit}
      />
      <EditReasonDialog open={reasonOpen} onOpenChange={setReasonOpen} onSubmit={submitEdit} />
      <ShortcutSheet open={helpOpen} onOpenChange={setHelpOpen} />
      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        tone="danger"
        title={t('accounting:entry.discard.title')}
        description={t('accounting:entry.discard.body')}
        confirmLabel={t('accounting:entry.discard.confirm')}
        onConfirm={() => {
          setDiscardOpen(false);
          onCancel();
        }}
      />
    </div>
  );
}

export const VoucherEntry = withLeaveGuard(VoucherEntryForm, { asksOnCancel: true });
