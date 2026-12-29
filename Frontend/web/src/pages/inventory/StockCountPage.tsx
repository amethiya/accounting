import type { StockCountDetail, StockCountLineView } from '@books/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { BlankCountSheet } from './BlankCountSheet.js';
import { COUNT_TONE } from './StockCountsPage.js';
import { useFeatureOn } from '../../entities/company-settings/index.js';
import { ItemPicker } from '../../entities/item/index.js';
import { ApiError } from '../../shared/api/client.js';
import { addStockCountItems, discardStockCount, finishStockCount, getStockCount, saveStockCountLines, scanIntoStockCount } from '../../shared/api/stockCounts.js';
import { useCompanyKey } from '../../shared/hooks/useCompanyKey.js';
import { useModuleMutation, useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { translateApiError, useInventoryTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatQuantity, normalizeDecimalInput } from '../../shared/lib/money.js';
import { Alert, ApiErrorState, BackLink, Checkbox, ConfirmAction, EmptyState, FormField, Input, PageSkeleton, PlainTable, PrintButton, SectionCard, SegmentedControl, StatusChip, col } from '../../shared/ui/index.js';

const SHOW = ['all', 'left', 'differs'] as const;
type Show = (typeof SHOW)[number];
const plain = (v: string): string => (v.includes('.') ? v.replace(/\.?0+$/, '') : v);
const isZero = (v: string): boolean => !/[1-9]/.test(v);

/** One line's quantity. It is saved when the person leaves the box or presses Enter, which also goes to the next line. */
function CountedInput({ line, onSave }: { line: StockCountLineView; onSave: (line: StockCountLineView, counted: string | null) => void }) {
  const { t } = useInventoryTranslation();
  const saved = line.counted === null ? '' : plain(line.counted);
  const [text, setText] = useState(saved);
  const [seen, setSeen] = useState(saved);
  // A scan or another person changed the line: show the new figure.
  if (seen !== saved) {
    setSeen(saved);
    setText(saved);
  }
  const commit = () => {
    const typed = text.trim() === '' ? null : normalizeDecimalInput(text, 4);
    if (typed !== null && typed.startsWith('-')) return;
    if (text.trim() !== '' && typed === null) return;
    if ((typed === null ? '' : plain(typed)) !== saved) onSave(line, typed);
  };
  return (
    <div
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const boxes = [...document.querySelectorAll<HTMLInputElement>('[data-count-box] input')];
        const next = boxes[boxes.indexOf(e.target as HTMLInputElement) + 1];
        if (next) next.select();
        else (e.target as HTMLInputElement).blur();
        next?.focus();
      }}
      data-count-box=""
      className="ml-auto w-28"
    >
      <Input value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} inputMode="decimal" autoComplete="off" maxLength={16} className="text-right" aria-label={t('inventory:counts.countedOf', { item: line.item.name })} />
    </div>
  );
}

function ScanInto({ onScan }: { onScan: (code: string) => Promise<string> }) {
  const { t } = useInventoryTranslation();
  const [code, setCode] = useState('');
  const [last, setLast] = useState<{ ok: boolean; text: string } | null>(null);
  const scan = () => {
    const typed = code.trim();
    if (typed === '') return;
    setCode('');
    onScan(typed).then(
      (text) => setLast({ ok: true, text }),
      (error: unknown) => setLast({ ok: false, text: t('common:scan.failed', { code: typed, reason: translateApiError(error) }) }),
    );
  };
  return (
    <FormField label={t('common:scan.label')} className="w-full sm:w-80">
      <div className="flex flex-col gap-1">
        <Input
          value={code}
          maxLength={60}
          autoComplete="off"
          placeholder={t('common:scan.placeholder')}
          aria-label={t('common:scan.label')}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            scan();
          }}
        />
        <span role="status" className={`text-sm ${last?.ok ? 'text-success' : 'text-danger'}`}>
          {last?.text}
        </span>
      </div>
    </FormField>
  );
}

/** `/inventory/counts/:id`: writing down what is on the shelf, then turning the differences into a draft adjustment (T-6607). */
export function StockCountPage() {
  const { t } = useInventoryTranslation();
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  const query = useModuleQuery(['inventory', 'count', id], (signal) => getStockCount(id, signal));
  const mayEdit = usePermission('inventory.edit');
  const mayFinish = usePermission('inventory.create');
  const barcodesOn = useFeatureOn('barcodes');
  const [showBooks, setShowBooks] = useState(false);
  const [show, setShow] = useState<Show>('all');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const finish = useModuleMutation((version: number) => finishStockCount(id, version));
  const discard = useModuleMutation((version: number) => discardStockCount(id, version));

  /** One write at a time, so each knows the version the last one left. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef<StockCountDetail | undefined>(undefined);
  if (query.data && query.data.version >= (latest.current?.id === query.data.id ? latest.current.version : -1)) latest.current = query.data;
  const keep = useCallback(
    (sheet: StockCountDetail) => {
      latest.current = sheet;
      queryClient.setQueryData(['module', companyKey, 'inventory', 'count', id], sheet);
      return sheet;
    },
    [queryClient, companyKey, id],
  );
  const inTurn = useCallback(<T,>(work: () => Promise<T>): Promise<T> => {
    const run = queue.current.then(work);
    queue.current = run.catch(() => undefined);
    return run;
  }, []);

  const saveLine = useCallback(
    (line: StockCountLineView, counted: string | null) => {
      const send = (version: number) => saveStockCountLines(id, { version, lines: [{ id: line.id, counted, note: line.note }] });
      setError(null);
      inTurn(async () => {
        try {
          keep(await send(latest.current?.version ?? 0));
        } catch (failure) {
          // Someone else is counting on the same sheet. This is another line, so read theirs and save ours after it.
          if (!(failure instanceof ApiError && failure.status === 409)) throw failure;
          keep(await send(keep(await getStockCount(id)).version));
        }
      }).catch((failure: unknown) => setError(translateApiError(failure)));
    },
    [id, inTurn, keep],
  );

  const sheet = query.data;
  const open = sheet?.status === 'open';
  const editable = open && mayEdit;
  const reveal = showBooks || !open;
  const rows = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    return (sheet?.lines ?? []).filter(
      (l) =>
        (show === 'all' || (show === 'left' ? l.counted === null : l.difference !== null && !isZero(l.difference))) &&
        (wanted === '' || [l.item.name, l.item.code, l.item.barcode, l.item.groupName].some((v) => v?.toLowerCase().includes(wanted))),
    );
  }, [sheet, show, search]);

  // Kept between renders: new columns would replace the box that is being typed in.
  const columns = useMemo(
    () => [
      col<StockCountLineView>('item', t('common:record.item'), (l) => (
        <span className="flex flex-col">
          <span className="font-medium">{l.item.name}</span>
          <span className="text-xs text-text-muted">{[l.item.code, l.item.groupName].filter(Boolean).join(' · ')}</span>
        </span>
      ), { mobile: 'title' }),
      col<StockCountLineView>('counted', t('inventory:counts.counted'), (l) => (editable ? <CountedInput line={l} onSave={saveLine} /> : l.counted === null ? <span className="text-text-muted">{t('inventory:counts.notCounted')}</span> : formatQuantity(l.counted)), { kind: 'number' }),
      col<StockCountLineView>('unit', t('inventory:stock.col.unit'), (l) => l.item.unit),
      ...(reveal
        ? [
            col<StockCountLineView>('book', t('inventory:counts.book'), (l) => formatQuantity(l.book), { kind: 'number' }),
            col<StockCountLineView>('difference', t('inventory:counts.difference'), (l) =>
              l.difference === null ? '—' : isZero(l.difference) ? <span className="text-success">{t('inventory:counts.same')}</span> : <span className="font-medium text-danger">{`${l.difference.startsWith('-') ? '' : '+'}${formatQuantity(l.difference)}`}</span>, { kind: 'number' }),
          ]
        : []),
    ],
    [t, editable, reveal, saveLine],
  );

  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('inventory:nav.counts')} />;
  if (!sheet) return <PageSkeleton variant="detail" />;
  const left = sheet.items - sheet.counted;
  const percent = sheet.items === 0 ? 0 : Math.round((sheet.counted / sheet.items) * 100);

  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/inventory/counts">{t('inventory:counts.back')}</BackLink>
      <SectionCard
        title={t('inventory:counts.sheetOf', { date: formatDate(sheet.date) })}
        description={[sheet.godown.name, sheet.note].filter(Boolean).join(' · ')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={COUNT_TONE[sheet.status]}>{t(`inventory:counts.status.${sheet.status}`)}</StatusChip>
            {open ? (
              <PrintButton variant="secondary" label={t('inventory:counts.printBlank')} disabled={sheet.lines.length === 0}>
                <BlankCountSheet sheet={sheet} />
              </PrintButton>
            ) : null}
            {editable ? <ConfirmAction label={t('inventory:counts.discard')} body={t('inventory:counts.discardBody')} variant="ghost" danger onConfirm={() => inTurn(() => discard.mutateAsync(latest.current!.version))} /> : null}
            {open && mayFinish ? (
              <ConfirmAction
                label={t('inventory:counts.finish')}
                body={left > 0 ? t('inventory:counts.finishLeft', { count: left }) : t('inventory:counts.finishBody')}
                done={t('inventory:counts.finished')}
                onConfirm={() => inTurn(() => finish.mutateAsync(latest.current!.version))}
              />
            ) : null}
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <div>
            <div className="mb-1 flex justify-between text-sm">
              <span>{t('inventory:counts.progress', { counted: sheet.counted, items: sheet.items })}</span>
              <span className="tabular-nums text-text-muted">{percent}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-surface-muted" role="progressbar" aria-label={t('inventory:counts.counted')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
              <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
            </div>
          </div>
          {sheet.status === 'done' ? (
            sheet.adjustment ? (
              <Alert
                tone="info"
                title={t(sheet.adjustment.status === 'posted' ? 'inventory:counts.adjusted' : 'inventory:counts.toPost')}
                description={
                  <Link className="text-primary hover:underline" to={`/inventory/adjustments/${sheet.adjustment.id}`}>
                    {t('inventory:counts.openAdjustment')}
                  </Link>
                }
              />
            ) : (
              <Alert tone="success" title={t('inventory:counts.allMatched')} />
            )
          ) : null}
          {error ? <Alert tone="danger" title={error} /> : null}
          {editable ? (
            <div className="flex flex-wrap items-start gap-4">
              {barcodesOn ? (
                <ScanInto
                  onScan={(code) =>
                    inTurn(async () => {
                      const hit = await scanIntoStockCount(id, code);
                      keep(await getStockCount(id));
                      return t('inventory:counts.scanned', { item: hit.line.item.name, counted: formatQuantity(hit.line.counted ?? '0'), unit: hit.line.item.unit });
                    })
                  }
                />
              ) : null}
              <FormField label={t('inventory:counts.addItem')} className="w-full sm:w-80">
                <ItemPicker
                  itemType="goods"
                  value={null}
                  aria-label={t('inventory:counts.addItem')}
                  onChange={(item) => {
                    if (!item) return;
                    setError(null);
                    inTurn(async () => keep(await addStockCountItems(id, [item.id]))).catch((failure: unknown) => setError(translateApiError(failure)));
                  }}
                />
              </FormField>
            </div>
          ) : null}
        </div>
      </SectionCard>
      {sheet.lines.length === 0 ? (
        <EmptyState title={t('inventory:counts.noItems')} description={t('inventory:counts.noItemsBody')} />
      ) : (
        <PlainTable<StockCountLineView>
          tableId="inventory.count.lines"
          rows={rows}
          columns={columns}
          search={{ value: search, onChange: setSearch, placeholder: t('inventory:counts.findItem') }}
          toolbarStart={
            <SegmentedControl
              aria-label={t('inventory:counts.show.label')}
              options={SHOW.filter((s) => s !== 'differs' || reveal).map((value) => ({ value, label: t(`inventory:counts.show.${value}`) }))}
              value={show}
              onValueChange={(v) => setShow(SHOW.find((s) => s === v) ?? 'all')}
            />
          }
          toolbarEnd={
            open ? (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={showBooks}
                  onChange={(e) => {
                    setShowBooks(e.target.checked);
                    if (!e.target.checked && show === 'differs') setShow('all');
                  }}
                />
                {t('inventory:counts.showBooks')}
              </label>
            ) : undefined
          }
          emptyTitle={t('inventory:counts.noMatch')}
        />
      )}
    </div>
  );
}
