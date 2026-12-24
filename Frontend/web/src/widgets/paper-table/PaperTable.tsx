import { PORTAL_DOWNLOAD_MAX_FILES } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { CheckCheck, Download, RotateCcw, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { PaperRowActions } from './PaperRowActions.js';
import { PaperViewer } from './PaperViewer.js';
import { useOpenInBooks } from './useOpenInBooks.js';
import { PaperKindIcon, PaperStatusChip, entryPathOf, useInvalidatePapers, usedPathOf } from '../../entities/customer-paper/index.js';
import type { PaperItem } from '../../entities/customer-paper/index.js';
import { AskPaperAgainDialog, useMarkPapers } from '../../features/ask-paper-again/index.js';
import { usePaperBesideStore } from '../../features/paper-beside/index.js';
import { UsePaperStatementDialog } from '../../features/use-paper-statement/index.js';
import { downloadPapers, fetchPaper, putPaperToUse, removePaper } from '../../shared/api/customerPortal.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime, formatMonth } from '../../shared/lib/dates.js';
import { saveBlob } from '../../shared/lib/download.js';
import { Badge, Button, ConfirmDialog, DataTable, toast } from '../../shared/ui/index.js';
import type { PaperListSettings } from '../paper-list/index.js';

export interface PaperTableProps {
  papers: PaperItem[];
  loading: boolean;
  side: 'customer' | 'accountant';
  /** The firm's inbox names the customer on every row. */
  showCustomer: boolean;
  canMark: boolean;
  downloadFrom: { companyId: string } | { firmId: string };
  emptyState: ReactNode;
  /** Takes the place of the rows when the list could not be loaded. */
  error?: ReactNode;
  /** Search, filters and pages, from `usePaperList`. */
  list: PaperListSettings;
}

/** Papers as rows: open one large, or tick several to download, finish or ask for again together. Used by the customer, by the accountant inside a customer, and by the firm's inbox. */
export function PaperTable({ papers, loading, side, showCustomer, canMark, downloadFrom, emptyState, error, list }: PaperTableProps) {
  const { t, i18n } = useAppTranslation(['portal', 'common']);
  const invalidate = useInvalidatePapers();
  const openInBooks = useOpenInBooks();
  const showBeside = usePaperBesideStore((s) => s.show);
  const mark = useMarkPapers();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [openPaper, setOpenPaper] = useState<PaperItem | null>(null);
  const [asking, setAsking] = useState<readonly PaperItem[] | null>(null);
  const [statement, setStatement] = useState<PaperItem | null>(null);
  const [removing, setRemoving] = useState<PaperItem | null>(null);
  const zip = useMutation({ mutationFn: (ids: string[]) => downloadPapers(downloadFrom, ids) });
  const receipt = useMutation({ mutationFn: (paper: PaperItem) => putPaperToUse(paper.company.id, paper.id, { as: 'expense_receipt' }) });

  // Rows that left the page (filtered, finished, another page) are no longer ticked.
  useEffect(() => {
    setSelected((current) => {
      const here = new Set(papers.map((p) => p.id));
      const kept = [...current].filter((id) => here.has(id));
      return kept.length === current.size ? current : new Set(kept);
    });
  }, [papers]);

  const chosen = papers.filter((p) => selected.has(p.id));
  const busy = mark.isPending || receipt.isPending;

  function open(paper: PaperItem) {
    setOpenPaper(paper);
    setOpenIndex(papers.findIndex((p) => p.id === paper.id));
  }
  function close() {
    setOpenPaper(null);
    setOpenIndex(null);
  }
  /** After a paper is dealt with it may leave the list, so the next one is now at its place. */
  function moveOn(paper: PaperItem) {
    const next = papers.filter((p) => p.id !== paper.id)[openIndex ?? 0];
    if (next) {
      setOpenPaper(next);
      setOpenIndex(openIndex);
    } else close();
  }

  async function setDone(list: readonly PaperItem[]): Promise<boolean> {
    try {
      const updated = await mark.mutateAsync({ papers: list, mark: { status: 'done' } });
      toast({ tone: 'success', title: t('portal:mark.done', { count: updated }) });
      setSelected(new Set());
      return true;
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
      return false;
    }
  }
  async function reopen(paper: PaperItem) {
    try {
      await mark.mutateAsync({ papers: [paper], mark: { status: 'new' } });
      close();
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
    }
  }
  async function download(paper: PaperItem) {
    try {
      const { blob, contentDisposition } = await fetchPaper(paper.company.id, paper.id);
      saveBlob(blob, contentDisposition, paper.fileName);
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
    }
  }
  async function downloadChosen() {
    try {
      const { blob, contentDisposition } = await zip.mutateAsync(chosen.map((p) => p.id));
      saveBlob(blob, contentDisposition, 'papers.zip');
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
    }
  }
  async function use(paper: PaperItem) {
    if (paper.kind === 'bank_statement') {
      close();
      setStatement(paper);
      return;
    }
    try {
      const { used } = await receipt.mutateAsync(paper);
      toast({
        tone: 'success',
        title: t('portal:use.receiptDone'),
        ...(used ? { action: { label: t('portal:use.openReceipt'), onClick: () => void openInBooks(paper.company.id, usedPathOf(used)) } } : {}),
      });
      moveOn(paper);
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
    } finally {
      void invalidate();
    }
  }
  /** Opens the customer's entry form with this paper beside it. */
  async function enter(paper: PaperItem) {
    const path = entryPathOf(paper.kind);
    if (path === null) return;
    close();
    if (await openInBooks(paper.company.id, path)) showBeside(paper);
  }

  const columns = useMemo<ColumnDef<PaperItem, unknown>[]>(
    () => [
      {
        id: 'paper',
        header: t('portal:column.paper'),
        meta: { kind: 'text', label: t('portal:column.paper'), mobile: 'title' },
        cell: ({ row: { original: p } }) => (
          <div className="flex min-w-0 max-w-[24rem] items-start gap-2">
            <PaperKindIcon kind={p.kind} className="mt-0.5 h-4 w-4 shrink-0 text-text-muted" />
            <div className="min-w-0">
              <div className="truncate font-medium text-text" title={p.fileName}>
                {p.fileName}
              </div>
              {p.status === 'resend' && p.statusReason ? (
                <div className="whitespace-normal text-xs text-warning">{p.statusReason}</div>
              ) : p.note ? (
                <div className="truncate text-xs text-text-muted" title={p.note}>
                  {p.note}
                </div>
              ) : null}
              {p.source === 'whatsapp' ? (
                <Badge variant="neutral" className="mt-1" title={t('portal:whatsapp.tagHint')}>
                  {t('portal:whatsapp.tag')}
                </Badge>
              ) : null}
            </div>
          </div>
        ),
      },
      ...(showCustomer
        ? [
            {
              id: 'customer',
              header: t('portal:column.customer'),
              meta: { kind: 'text', label: t('portal:column.customer'), mobile: 'subtitle' },
              cell: ({ row }) => (
                <span className="block max-w-[14rem] truncate font-medium" title={row.original.company.name}>
                  {row.original.company.name}
                </span>
              ),
            } satisfies ColumnDef<PaperItem, unknown>,
          ]
        : []),
      { id: 'kind', header: t('portal:column.kind'), meta: { kind: 'text', label: t('portal:column.kind'), mobile: showCustomer ? 'detail' : 'subtitle' }, cell: ({ row }) => <span className="whitespace-nowrap">{t(`portal:kind.${row.original.kind}`)}</span> },
      { id: 'month', header: t('portal:column.month'), meta: { kind: 'text', label: t('portal:column.month'), mobile: 'detail' }, cell: ({ row }) => <span className="whitespace-nowrap">{formatMonth(row.original.period, i18n.language)}</span> },
      { id: 'status', header: t('portal:column.status'), meta: { kind: 'status', label: t('portal:column.status'), mobile: 'detail' }, cell: ({ row }) => <PaperStatusChip status={row.original.status} side={side} /> },
      {
        id: 'sent',
        header: t('portal:column.sent'),
        meta: { kind: 'date', label: t('portal:column.sent'), mobile: 'detail' },
        cell: ({ row }) => <span title={formatDateTime(row.original.createdAt)}>{formatDate(row.original.createdAt)}</span>,
      },
      { id: 'sentBy', header: t('portal:column.sentBy'), meta: { kind: 'text', label: t('portal:column.sentBy'), mobile: 'hidden' }, cell: ({ row }) => row.original.uploadedBy.name },
    ],
    [t, i18n.language, showCustomer, side],
  );

  const notDone = chosen.filter((p) => p.status !== 'done');
  const askable = chosen.filter((p) => p.used === null);
  // What the viewer shows follows the list: a paper marked in the list changes in the viewer too.
  const shown = openPaper ? (papers.find((p) => p.id === openPaper.id) ?? openPaper) : null;

  return (
    <>
      <DataTable
        columns={columns}
        data={papers}
        loading={loading}
        error={error}
        {...list}
        getRowId={(p) => p.id}
        onRowClick={open}
        emptyState={emptyState}
        maxHeight="none"
        selection={{ selectedIds: selected, onSelectedIdsChange: setSelected, getRowLabel: (p) => t('portal:select.row', { name: p.fileName }) }}
        rowActions={(p) => (
          <PaperRowActions
            paper={p}
            canMark={canMark}
            onOpen={() => open(p)}
            onDownload={() => void download(p)}
            onDone={() => void setDone([p])}
            onRemove={() => setRemoving(p)}
          />
        )}
      />

      {chosen.length > 0 ? (
        <div
          role="status"
          className="sticky bottom-4 z-20 mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface-elevated px-4 py-3 shadow-lg"
        >
          <span className="text-sm font-medium text-text">{t('portal:select.count', { count: chosen.length })}</span>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
              <X aria-hidden="true" className="h-4 w-4" />
              {t('portal:select.clear')}
            </Button>
            <Button type="button" variant="outline" size="sm" loading={zip.isPending} disabled={chosen.length > PORTAL_DOWNLOAD_MAX_FILES} onClick={() => void downloadChosen()}>
              <Download aria-hidden="true" className="h-4 w-4" />
              {t('portal:select.download')}
            </Button>
            {canMark ? (
              <>
                <Button type="button" variant="outline" size="sm" disabled={busy || askable.length === 0} onClick={() => setAsking(askable)}>
                  <RotateCcw aria-hidden="true" className="h-4 w-4" />
                  {t('portal:mark.again')}
                </Button>
                <Button type="button" size="sm" loading={mark.isPending} disabled={notDone.length === 0} onClick={() => void setDone(notDone)}>
                  <CheckCheck aria-hidden="true" className="h-4 w-4" />
                  {t('portal:mark.asDone')}
                </Button>
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      <PaperViewer
        paper={shown}
        side={side}
        canMark={canMark}
        busy={busy}
        onClose={close}
        hasPrevious={openIndex !== null && openIndex > 0}
        hasNext={openIndex !== null && openIndex < papers.length - 1}
        onStep={(by) => {
          const next = papers[(openIndex ?? 0) + by];
          if (next) open(next);
        }}
        onDone={(p) => void setDone([p]).then((ok) => ok && moveOn(p))}
        onAgain={(p) => setAsking([p])}
        onReopen={(p) => void reopen(p)}
        onUse={(p) => void use(p)}
        onEnter={shown && entryPathOf(shown.kind) ? (p) => void enter(p) : undefined}
        onOpenUsed={(p) => {
          if (p.used) void openInBooks(p.company.id, usedPathOf(p.used));
        }}
        onDownload={(p) => void download(p)}
        onRemove={setRemoving}
      />
      <AskPaperAgainDialog
        papers={asking}
        onClose={() => setAsking(null)}
        onDone={() => {
          setSelected(new Set());
          close();
        }}
      />
      <UsePaperStatementDialog
        paper={statement}
        onClose={() => setStatement(null)}
        onUsed={(used) => {
          if (statement) void openInBooks(statement.company.id, usedPathOf(used));
        }}
        onAddAccount={(p) => {
          setStatement(null);
          void openInBooks(p.company.id, '/masters/bank-accounts');
        }}
      />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(next) => !next && setRemoving(null)}
        tone="danger"
        title={t('portal:remove.title')}
        description={t('portal:remove.description', { name: removing?.fileName ?? '' })}
        confirmLabel={t('portal:remove.open')}
        cancelLabel={t('common:actions.cancel')}
        onConfirm={async () => {
          if (!removing) return;
          try {
            await removePaper(removing.company.id, removing.id);
          } catch (e) {
            toast({ tone: 'danger', title: translateApiError(e) });
            throw e;
          } finally {
            void invalidate();
          }
          toast({ tone: 'success', title: t('portal:remove.done') });
          close();
        }}
      />
    </>
  );
}
