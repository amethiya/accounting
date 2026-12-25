import type { AdjustmentDetail, StockAdjustmentReason, StockDirection } from '@books/shared';
import { TriangleAlert, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';

import { useGodownOptions } from '../../../entities/godown/index.js';
import {
  adjustmentLinesFromDetail,
  newAdjustmentLine,
  serverLineErrors,
  totalsByUnit,
  useInvalidateInventoryDocs,
  validateAdjustment,
} from '../../../entities/inventory-doc/index.js';
import type { AdjustmentLineState, InventoryEntryExtra, InventoryEntryOutcome } from '../../../entities/inventory-doc/index.js';
import { StockItemCombobox } from '../../../entities/item/index.js';
import { useFetchReviewStatus, useReviewerName } from '../../../entities/review-item/index.js';
import { QuantityCell, useAvailability, useInventorySummary } from '../../../entities/stock/index.js';
import { LotPicker } from '../../../features/pick-lots/index.js';
import { PostInventoryDocDialog, usePostInventoryDoc } from '../../../features/post-inventory-doc/index.js';
import { SubmitForReviewDialog, useSubmitForReview } from '../../../features/submit-for-review/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { createInventoryDoc, updateInventoryDoc } from '../../../shared/api/inventory.js';
import type { InventoryDocWrite } from '../../../shared/api/inventory.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { enumLabel, translateApiError, useFieldErrorText, useInventoryTranslation } from '../../../shared/i18n/index.js';
import { todayIso } from '../../../shared/lib/dates.js';
import { attemptKeys } from '../../../shared/lib/idempotency.js';
import { compareMoney } from '../../../shared/lib/money.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Alert, Button, FormActions, FormGrid, FormSection, Input, QuantityField, RateField, Select, SaveTip } from '../../../shared/ui/index.js';
import { withLeaveGuard } from '../../../shared/ui/leaveGuard.js';

const DOCUMENT_TYPE = 'stock_adjustment';
const REASONS: readonly StockAdjustmentReason[] = ['shortage', 'damage', 'expiry', 'excess', 'physical_count', 'other'];
const DIRECTIONS: readonly StockDirection[] = ['in', 'out'];
// Full class strings so Tailwind sees them; the godown and unit-cost columns exist only when they apply.
const COLUMNS = {
  plain: 'lg:grid-cols-[2rem_minmax(11rem,2.2fr)_6.5rem_8rem_9rem_minmax(7rem,1.4fr)_2rem]',
  godown: 'lg:grid-cols-[2rem_minmax(11rem,2fr)_minmax(8rem,1.2fr)_6.5rem_8rem_9rem_minmax(7rem,1.2fr)_2rem]',
  cost: 'lg:grid-cols-[2rem_minmax(11rem,2fr)_6.5rem_8rem_8rem_9rem_minmax(7rem,1.2fr)_2rem]',
  both: 'lg:grid-cols-[2rem_minmax(10rem,1.8fr)_minmax(7rem,1.1fr)_6.5rem_8rem_8rem_9rem_minmax(6rem,1fr)_2rem]',
} as const;

export interface StockAdjustmentEntryProps {
  mode: 'create' | 'edit';
  /** `reviewer` is the review screen's "Correct before approving": Save only, against the client's company. */
  role?: 'author' | 'reviewer' | undefined;
  /** The client the document belongs to (reviewer role only). Never typed in: it comes from the review item. */
  companyId?: string | undefined;
  /** False when the document already has a review item or direct posting is not allowed: Save draft only (post/submit go through the view page's review actions). Defaults to true. */
  directActionsAllowed?: boolean | undefined;
  doc?: AdjustmentDetail | undefined;
  onDone: (doc: AdjustmentDetail, outcome: InventoryEntryOutcome, extra?: InventoryEntryExtra) => void;
  onCancel: () => void;
  /** After a version conflict: the page reloads the document and rebuilds the form. */
  onReload?: (() => void) | undefined;
}

const cellId = (baseId: string, row: number, col: string): string => `${baseId}-r${row}-${col}`;

/**
 * Keyboard-first stock adjustment entry (T-1208 D3/D4): header (date, narration) and a line grid with item, godown
 * (multi-godown only), direction In/Out, quantity, unit cost (In lines, and only where values are visible), reason and
 * a line narration. Each Out line shows the Available quantity in its godown at the document date and a warning when
 * the quantity is more than that; the server's `STOCK_GOES_NEGATIVE` stays authoritative. Save actions follow the
 * permissions exactly as the transfer entry's do. Enter adds a line, Ctrl/Cmd+Enter saves the draft.
 */
function StockAdjustmentEntryForm({ mode, role = 'author', companyId, doc, directActionsAllowed = true, onDone, onCancel, onReload }: StockAdjustmentEntryProps) {
  const reviewer = role === 'reviewer';
  const { t } = useInventoryTranslation();
  const fieldError = useFieldErrorText();
  const baseId = useId();
  const canCreate = usePermission('inventory.create');
  const canEdit = usePermission('inventory.edit');
  const canApprove = usePermission('inventory.approve');
  const canSeeValues = usePermission('accounting.view');
  const draftAllowed = reviewer ? mode === 'edit' : mode === 'create' ? canCreate : canEdit;
  const postAllowed = !reviewer && draftAllowed && directActionsAllowed && canApprove;
  const submitAllowed = !reviewer && draftAllowed && directActionsAllowed && !canApprove;
  // The server's `valuesVisible` decides for an existing document; for a new one the permission is the hint (the server still refuses a cost it does not allow).
  const withCost = doc ? doc.valuesVisible : canSeeValues;

  const summary = useInventorySummary(true, companyId);
  const multiGodown = summary.data?.multiGodown === true;
  const godowns = useGodownOptions(true, companyId);
  const godownOptions = useMemo(() => (godowns.data?.data ?? []).map((g) => ({ value: g.id, label: g.name })), [godowns.data]);
  const defaultGodown = godowns.data?.data.find((g) => g.isDefault)?.id ?? '';

  const [date, setDate] = useState(doc?.date ?? todayIso());
  const [narration, setNarration] = useState(doc?.narration ?? '');
  const [lines, setLines] = useState<AdjustmentLineState[]>(() => (doc && doc.lines.length > 0 ? adjustmentLinesFromDetail(doc) : [newAdjustmentLine()]));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const version = useRef(doc?.version ?? 0);
  const [keys] = useState(attemptKeys);
  const focusAfter = useRef<{ row: number; col: string } | null>(null);

  const invalidate = useInvalidateInventoryDocs(companyId);
  const post = usePostInventoryDoc('adjustment');
  const submitMutation = useSubmitForReview();
  const fetchStatus = useFetchReviewStatus();
  const reviewerName = useReviewerName();
  const [postTarget, setPostTarget] = useState<InventoryDocWrite<'adjustment'> | null>(null);
  const [submitTarget, setSubmitTarget] = useState<{ saved: InventoryDocWrite<'adjustment'>; reviewer: string } | null>(null);
  const dialogFinished = useRef(false);

  // A new line starts in the default godown, so its Available quantity shows at once.
  const lineGodown = (l: AdjustmentLineState): string => (multiGodown ? l.godownId : '');
  const { availableOf } = useAvailability({
    asOf: date,
    groups: lines.flatMap((l) => (l.item && l.direction === 'out' ? [{ godownId: lineGodown(l), itemIds: [l.item.id] }] : [])),
    companyId,
  });

  const setLine = (row: number, patch: Partial<AdjustmentLineState>) => setLines((prev) => prev.map((l, i) => (i === row ? { ...l, ...patch } : l)));
  const focusCell = useCallback(
    (row: number, col: string) => {
      window.requestAnimationFrame(() => document.getElementById(cellId(baseId, row, col))?.focus());
    },
    [baseId],
  );
  const addLine = () => {
    setLines((prev) => {
      const last = prev[prev.length - 1];
      return [...prev, newAdjustmentLine(last?.godownId || defaultGodown, last?.direction ?? 'out', last?.reason ?? 'shortage')];
    });
    focusAfter.current = { row: lines.length, col: 'item' };
  };
  useEffect(() => {
    const target = focusAfter.current;
    if (target && lines.length > target.row) {
      focusAfter.current = null;
      focusCell(target.row, target.col);
    }
  }, [lines.length, focusCell]);
  // Lines of a new document (and the blank first one) default to the default godown once the options arrive.
  useEffect(() => {
    if (mode === 'create' && defaultGodown) setLines((prev) => prev.map((l) => (l.godownId === '' ? { ...l, godownId: defaultGodown } : l)));
  }, [mode, defaultGodown]);
  const removeLine = (row: number) => setLines((prev) => (prev.length <= 1 ? [newAdjustmentLine(defaultGodown)] : prev.filter((_, i) => i !== row)));

  function showServerError(error: unknown) {
    if (error instanceof ApiError) {
      const lineErrors = serverLineErrors(error.fieldIssues);
      if (Object.keys(lineErrors).length > 0) setErrors((prev) => ({ ...prev, ...lineErrors }));
      if (error.status === 409 && (error.reason === 'INVENTORY_VERSION_CONFLICT' || error.reason === 'REVIEW_DOCUMENT_LOCKED')) setStale(true);
    }
    setBanner(translateApiError(error));
  }

  async function save(): Promise<InventoryDocWrite<'adjustment'> | null> {
    setBanner(null);
    setStale(false);
    const built = validateAdjustment({ date, narration, lines, withCost, multiGodown });
    setErrors(built.errors);
    if (!built.body) {
      setBanner(t('inventory:docs.entry.fixErrors'));
      return null;
    }
    setBusy(true);
    try {
      const saved =
        mode === 'create' || !doc
          ? await createInventoryDoc('adjustment', built.body, false, keys.keyFor(built.body))
          : await updateInventoryDoc('adjustment', doc.id, built.body, version.current, companyId);
      version.current = saved.doc.version;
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
    if (saved) onDone(saved.doc, reviewer ? 'edited' : mode === 'create' ? 'draft' : 'edited', { warnings: saved.warnings });
  }

  /** Saves the draft, then the post confirmation shows the server's warnings for exactly what was saved. */
  async function saveAndPost() {
    if (!postAllowed || busy) return;
    const saved = await save();
    if (!saved) return;
    dialogFinished.current = false;
    setPostTarget(saved);
  }

  async function confirmPost() {
    if (!postTarget) return;
    const result = await post.mutateAsync({ id: postTarget.doc.id, expectedVersion: postTarget.doc.version });
    dialogFinished.current = true;
    onDone(result.doc, 'posted', { warnings: result.warnings });
  }

  async function submitSaved(saved: InventoryDocWrite<'adjustment'>, who: string) {
    dialogFinished.current = true;
    try {
      await submitMutation.mutateAsync({ documentType: DOCUMENT_TYPE, documentId: saved.doc.id, documentVersion: saved.doc.version });
      onDone(saved.doc, 'submitted', { reviewer: who });
    } catch (error) {
      // The draft stays; the document page shows it with the reason and the Submit button.
      onDone(saved.doc, 'draft', { warnings: saved.warnings, submitError: translateApiError(error) });
    }
  }

  /** Review turned out to be on when posting: submit the saved draft instead. */
  async function submitInstead() {
    if (!postTarget) return;
    const status = await fetchStatus(DOCUMENT_TYPE, postTarget.doc.id);
    await submitSaved(postTarget, reviewerName.ofStatus(status));
  }

  async function saveAndSubmit() {
    if (!submitAllowed || busy) return;
    const saved = await save();
    if (!saved) return;
    try {
      const status = await fetchStatus(DOCUMENT_TYPE, saved.doc.id);
      if (!status.capabilities.canSubmit) {
        onDone(saved.doc, 'draft', { warnings: saved.warnings });
        return;
      }
      dialogFinished.current = false;
      setSubmitTarget({ saved, reviewer: reviewerName.ofStatus(status) });
    } catch (error) {
      onDone(saved.doc, 'draft', { warnings: saved.warnings, submitError: translateApiError(error) });
    }
  }

  function onGridKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const target = event.target as HTMLElement;
    // A combobox or select owns its Enter; a button keeps meaning "press".
    if (target.tagName !== 'INPUT' || target.getAttribute('role') === 'combobox') return;
    event.preventDefault();
    const row = Number(target.closest('[data-row]')?.getAttribute('data-row') ?? lines.length - 1);
    if (row >= lines.length - 1) addLine();
    else focusCell(row + 1, 'item');
  }

  function onFormKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void saveDraft();
    }
  }

  const disabled = busy || !draftAllowed;
  const columns = COLUMNS[multiGodown && withCost ? 'both' : multiGodown ? 'godown' : withCost ? 'cost' : 'plain'];
  const directionOptions = DIRECTIONS.map((d) => ({ value: d, label: t(`inventory:docs.direction.${d}`) }));
  const reasonOptions = REASONS.map((r) => ({ value: r, label: enumLabel(t, 'stockAdjustmentReason', r) }));
  const validQty = (v: string): boolean => /^\d+(\.\d+)?$/.test(v.trim());
  const totalsLabelled = (direction: StockDirection) =>
    totalsByUnit(lines.flatMap((l) => (l.item && l.direction === direction && validQty(l.quantity) ? [{ unit: l.item.unit, quantity: l.quantity.trim() }] : []))).map((x) => ({
      ...x,
      label: t(`inventory:docs.direction.${direction}`),
    }));
  const totals = [...totalsLabelled('in'), ...totalsLabelled('out')];

  return (
    <>
      <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-5 shadow-card" onKeyDown={onFormKeyDown}>
        {banner ? (
          <Alert
            tone="danger"
            title={banner}
            description={
              stale && onReload ? (
                <Button type="button" variant="outline" size="sm" onClick={onReload}>
                  {t('inventory:docs.entry.reload')}
                </Button>
              ) : undefined
            }
          />
        ) : null}

        <FormSection title={t('inventory:docs.entry.section.details.title')} description={t('inventory:docs.entry.section.details.description')}>
          <FormGrid columns={2}>
          <Field label={t('inventory:docs.entry.date')} error={fieldError(errors['date'])} id={`${baseId}-date`}>
            <Input id={`${baseId}-date`} type="date" value={date} disabled={disabled} onChange={(e) => setDate(e.target.value)} aria-invalid={Boolean(errors['date'])} />
          </Field>
          <Field label={t('inventory:docs.entry.narration')} id={`${baseId}-narration`}>
            <Input id={`${baseId}-narration`} value={narration} maxLength={500} disabled={disabled} autoComplete="off" onChange={(e) => setNarration(e.target.value)} />
          </Field>
          </FormGrid>
        </FormSection>

        <FormSection title={t('inventory:docs.entry.section.items.title')} description={t('inventory:docs.entry.section.items.description')}>
        <div className="overflow-hidden rounded-lg border border-border bg-surface shadow-card">
          <div role="table" aria-label={t('inventory:docs.entry.grid.label')} className="flex flex-col" onKeyDown={onGridKeyDown}>
            <div role="row" className={`hidden gap-2 rounded-t-md bg-header px-3 py-2 text-sm font-semibold text-header-foreground lg:grid ${columns}`}>
              <span role="columnheader" className="text-center">
                {t('inventory:docs.entry.grid.number')}
              </span>
              <span role="columnheader">{t('inventory:docs.entry.grid.item')}</span>
              {multiGodown ? <span role="columnheader">{t('inventory:docs.entry.grid.godown')}</span> : null}
              <span role="columnheader">{t('inventory:docs.entry.grid.direction')}</span>
              <span role="columnheader" className="text-right">
                {t('inventory:docs.entry.grid.quantity')}
              </span>
              {withCost ? (
                <span role="columnheader" className="text-right">
                  {t('inventory:docs.entry.grid.unitCost')}
                </span>
              ) : null}
              <span role="columnheader">{t('inventory:docs.entry.grid.reason')}</span>
              <span role="columnheader">{t('inventory:docs.entry.grid.narration')}</span>
              <span role="columnheader">
                <span className="sr-only">{t('inventory:docs.entry.grid.actions')}</span>
              </span>
            </div>
            {lines.map((line, row) => {
              const n = row + 1;
              const itemError = fieldError(errors[`lines.${row}.itemId`]);
              const godownError = fieldError(errors[`lines.${row}.godownId`]);
              const qtyError = fieldError(errors[`lines.${row}.quantity`]);
              const costError = fieldError(errors[`lines.${row}.unitCost`]);
              const showAvailable = line.item !== null && line.direction === 'out' && (!multiGodown || line.godownId !== '');
              const available = line.item && showAvailable ? availableOf(lineGodown(line), line.item.id) : undefined;
              const short = available !== undefined && validQty(line.quantity) && compareMoney(line.quantity.trim(), available) === 1;
              return (
                <div
                  key={line.key}
                  role="row"
                  data-row={row}
                  className={`grid animate-in grid-cols-2 gap-x-2 gap-y-1.5 border-b border-border px-3 py-2 duration-fast fade-in lg:items-start lg:py-1.5 ${columns}`}
                >
                  <div className="col-span-2 flex items-center justify-between lg:hidden">
                    <span className="text-xs font-medium text-text-muted">{t('inventory:docs.entry.grid.lineN', { n })}</span>
                    <RemoveButton disabled={disabled} onClick={() => removeLine(row)} label={t('inventory:docs.entry.grid.removeLine', { n })} />
                  </div>
                  <span role="cell" className="hidden h-8 items-center justify-center text-xs tabular-nums text-text-subtle lg:flex">
                    {n}
                  </span>
                  <div role="cell" className="col-span-2 flex flex-col gap-0.5 lg:col-span-1">
                    <span className="text-xs text-text-muted lg:sr-only">{t('inventory:docs.entry.grid.item')}</span>
                    <StockItemCombobox
                      id={cellId(baseId, row, 'item')}
                      value={line.item}
                      onChange={(item) => setLine(row, { item, lots: [] })}
                      {...(companyId ? { companyId } : {})}
                      inputClassName="h-8 py-1 text-sm"
                      autoSelect
                      openOnFocus={false}
                      disabled={disabled}
                      aria-label={t('inventory:docs.entry.grid.itemOf', { n })}
                      aria-invalid={Boolean(itemError)}
                    />
                    {itemError ? <span className="text-xs text-danger">{itemError}</span> : null}
                    {showAvailable && line.item ? (
                      <span className="text-xs text-text-muted" data-testid={`available-${row}`}>
                        {t('inventory:docs.entry.available')} {available !== undefined ? <QuantityCell value={available} unit={line.item.unit} /> : '…'}
                      </span>
                    ) : null}
                  </div>
                  {multiGodown ? (
                    <div role="cell" className="col-span-2 flex flex-col gap-0.5 lg:col-span-1">
                      <span className="text-xs text-text-muted lg:sr-only">{t('inventory:docs.entry.grid.godown')}</span>
                      <Select
                        id={cellId(baseId, row, 'godown')}
                        options={godownOptions}
                        {...withDefined('value', line.godownId || undefined)}
                        placeholder={t('inventory:docs.entry.pickGodown')}
                        disabled={disabled}
                        onValueChange={(godownId) => setLine(row, { godownId, ...(line.direction === 'out' ? { lots: [] } : {}) })}
                        aria-label={t('inventory:docs.entry.grid.godownOf', { n })}
                        aria-invalid={Boolean(godownError)}
                        className="h-8 py-1 text-sm"
                      />
                      {godownError ? <span className="text-xs text-danger">{godownError}</span> : null}
                    </div>
                  ) : null}
                  <div role="cell" className="flex flex-col gap-0.5">
                    <span className="text-xs text-text-muted lg:sr-only">{t('inventory:docs.entry.grid.direction')}</span>
                    <Select
                      id={cellId(baseId, row, 'direction')}
                      options={directionOptions}
                      value={line.direction}
                      disabled={disabled}
                      onValueChange={(d) => setLine(row, { direction: d === 'in' ? 'in' : 'out', lots: [], ...(d === 'in' ? {} : { unitCost: '' }) })}
                      aria-label={t('inventory:docs.entry.grid.directionOf', { n })}
                      className="h-8 py-1 text-sm"
                    />
                  </div>
                  <div role="cell" className="flex flex-col gap-0.5">
                    <span className="text-xs text-text-muted lg:sr-only">{t('inventory:docs.entry.grid.quantity')}</span>
                    <QuantityField
                      id={cellId(baseId, row, 'quantity')}
                      value={line.quantity}
                      onChange={(quantity) => setLine(row, { quantity })}
                      disabled={disabled}
                      className="h-8 py-1 text-sm"
                      aria-label={t('inventory:docs.entry.grid.quantityOf', { n })}
                      aria-invalid={Boolean(qtyError)}
                    />
                    {qtyError ? <span className="text-xs text-danger">{qtyError}</span> : null}
                    <LotPicker item={line.item} quantity={line.quantity} godownId={lineGodown(line)} direction={line.direction} value={line.lots} onChange={(lots) => setLine(row, { lots })} disabled={disabled} companyId={companyId} />
                    {short ? (
                      <span className="inline-flex items-start gap-1 text-xs text-warning" data-testid={`short-${row}`}>
                        <TriangleAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        {t('inventory:docs.entry.moreThanAvailable')}
                      </span>
                    ) : null}
                  </div>
                  {withCost ? (
                    <div role="cell" className="flex flex-col gap-0.5">
                      <span className="text-xs text-text-muted lg:sr-only">{t('inventory:docs.entry.grid.unitCost')}</span>
                      {line.direction === 'in' ? (
                        <>
                          <RateField
                            id={cellId(baseId, row, 'unitCost')}
                            value={line.unitCost}
                            onChange={(unitCost) => setLine(row, { unitCost })}
                            disabled={disabled}
                            placeholder={t('inventory:docs.entry.currentCost')}
                            className="h-8 py-1 text-sm"
                            aria-label={t('inventory:docs.entry.grid.unitCostOf', { n })}
                            aria-invalid={Boolean(costError)}
                          />
                          {costError ? <span className="text-xs text-danger">{costError}</span> : null}
                        </>
                      ) : (
                        <span aria-hidden="true" className="hidden h-8 items-center justify-end text-text-subtle lg:flex">
                          —
                        </span>
                      )}
                    </div>
                  ) : null}
                  <div role="cell" className="flex flex-col gap-0.5">
                    <span className="text-xs text-text-muted lg:sr-only">{t('inventory:docs.entry.grid.reason')}</span>
                    <Select
                      id={cellId(baseId, row, 'reason')}
                      options={reasonOptions}
                      value={line.reason}
                      disabled={disabled}
                      onValueChange={(r) => setLine(row, { reason: REASONS.find((x) => x === r) ?? 'other' })}
                      aria-label={t('inventory:docs.entry.grid.reasonOf', { n })}
                      className="h-8 py-1 text-sm"
                    />
                  </div>
                  <div role="cell" className="col-span-2 flex flex-col gap-0.5 lg:col-span-1">
                    <span className="text-xs text-text-muted lg:sr-only">{t('inventory:docs.entry.grid.narration')}</span>
                    <Input
                      id={cellId(baseId, row, 'narration')}
                      value={line.narration}
                      maxLength={200}
                      disabled={disabled}
                      autoComplete="off"
                      onChange={(e) => setLine(row, { narration: e.target.value })}
                      aria-label={t('inventory:docs.entry.grid.narrationOf', { n })}
                      className="h-8 py-1 text-sm"
                    />
                  </div>
                  <div role="cell" className="hidden lg:flex lg:h-8 lg:items-center">
                    <RemoveButton disabled={disabled} onClick={() => removeLine(row)} label={t('inventory:docs.entry.grid.removeLine', { n })} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={addLine}>
              {t('inventory:docs.entry.addLine')}
            </Button>
            <span className="text-sm text-text-muted" data-testid="entry-totals">
              {totals.length > 0 ? `${t('inventory:docs.entry.total')}: ${totals.map((x) => `${x.label} ${x.quantity} ${x.unit}`).join(', ')}` : ''}
            </span>
          </div>
        </div>
        {errors['lines'] ? <p className="text-sm text-danger">{fieldError(errors['lines'])}</p> : null}
        <p className="text-xs text-text-subtle">{t('inventory:docs.entry.shortcuts')}</p>
        </FormSection>

        <FormActions
          className="-mx-5 -mb-5 mt-4 rounded-b-lg"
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
              {reviewer ? t('inventory:docs.entry.saveCorrection') : t('inventory:docs.entry.saveDraft')}
            </Button>
</SaveTip>
          ) : null}
          {postAllowed ? (
            <SaveTip action="post">
<Button type="button" loading={busy} onClick={() => void saveAndPost()}>
              {t('inventory:docs.entry.saveAndPost')}
            </Button>
</SaveTip>
          ) : null}
          {submitAllowed ? (
            <SaveTip action="submit">
<Button type="button" loading={busy} onClick={() => void saveAndSubmit()}>
              {t('inventory:docs.entry.saveAndSubmit')}
            </Button>
</SaveTip>
          ) : null}
            </>
          }
        />
      </div>

      {postTarget ? (
        <PostInventoryDocDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              const saved = postTarget;
              setPostTarget(null);
              // Closed without posting: the draft is saved; take the user to it.
              if (!dialogFinished.current) onDone(saved.doc, 'draft', { warnings: saved.warnings });
            }
          }}
          summary={{
            date: postTarget.doc.date,
            godowns: [...new Set(postTarget.doc.lines.map((l) => l.godown.name))],
            lineCount: postTarget.doc.lines.length,
            totals: (['in', 'out'] as const).flatMap((d) =>
              totalsByUnit(postTarget.doc.lines.filter((l) => l.direction === d).map((l) => ({ unit: l.item.unit, quantity: l.quantity }))).map((x) => ({
                ...x,
                label: t(`inventory:docs.direction.${d}`),
              })),
            ),
            warnings: postTarget.warnings,
            names: {
              item: (id) => postTarget.doc.lines.find((l) => l.item.id === id)?.item.name,
              godown: (id) => postTarget.doc.lines.find((l) => l.godown.id === id)?.godown.name,
            },
          }}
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
              if (!dialogFinished.current) onDone(target.saved.doc, 'draft', { warnings: target.saved.warnings });
            }
          }}
          reviewer={submitTarget.reviewer}
          onConfirm={() => submitSaved(submitTarget.saved, submitTarget.reviewer)}
        />
      ) : null}
    </>
  );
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

export const StockAdjustmentEntry = withLeaveGuard(StockAdjustmentEntryForm);
