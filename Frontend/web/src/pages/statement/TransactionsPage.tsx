import type { TxnSelection } from '@books/shared';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { isTxnPosted, toApiFilter, useStatementSummary, useStatementTxns, useTxnUrlState } from '../../entities/statement-txn/index.js';
import type { TxnAssignmentTab, TxnPostingTab } from '../../entities/statement-txn/index.js';
import { AssignTxnsDialog } from '../../features/assign-statement-txns/index.js';
import { PostStatementTxnsAction } from '../../features/post-statement-txns/index.js';
import { SortBankLines } from '../../features/sort-bank-lines/index.js';
import { UnpostStatementTxnsAction } from '../../features/unpost-statement-txns/index.js';
import { usePanelParam } from '../../shared/hooks/usePanelParam.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useStatementTranslation } from '../../shared/i18n/index.js';
import { formatCount } from '../../shared/lib/format-count.js';
import { Button, Can, EmptyState, SegmentedControl } from '../../shared/ui/index.js';
import { StatementFilterBar } from '../../widgets/statement-filter-bar/index.js';
import { StatementReviewTable } from '../../widgets/statement-review-table/index.js';
import type { ReviewSelection } from '../../widgets/statement-review-table/index.js';
import { StatementTxnDetailPanel } from '../../widgets/statement-txn-detail-panel/index.js';

function AssignAction({ selection, presetPartyId }: { selection: ReviewSelection; presetPartyId: string | undefined }) {
  const { t } = useStatementTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        {t('statement:txns.assign.open')}
      </Button>
      {open ? (
        <AssignTxnsDialog
          open={open}
          onOpenChange={setOpen}
          selection={selection.selection}
          count={selection.count}
          rows={selection.rows}
          presetPartyId={presetPartyId}
          onAssigned={selection.clear}
          onStale={selection.clear}
        />
      ) : null}
    </>
  );
}

/** Unpost works on posted rows only: the ids are narrowed to them, and a filter selection gains `posting: 'posted'`. */
function UnpostAction({ selection }: { selection: ReviewSelection }) {
  const posted = selection.rows.filter(isTxnPosted);
  const narrowed: TxnSelection =
    selection.mode === 'ids'
      ? { mode: 'ids', ids: posted.map((row) => row.id) }
      : { mode: 'filter', filter: { ...selection.filter, posting: 'posted' }, expectedCount: Math.max(selection.postedCount, 1) };
  return <UnpostStatementTxnsAction selection={narrowed} count={selection.mode === 'ids' ? posted.length : selection.postedCount} onDone={selection.clear} />;
}

/** `/statement/transactions`: the core review screen (T-0411 WP-C). */
export function TransactionsPage() {
  const { t } = useStatementTranslation();
  const tabOptions = [
    { value: 'unassigned', label: t('statement:txns.tab.unassigned') },
    { value: 'assigned', label: t('statement:txns.tab.assigned') },
    { value: 'all', label: t('statement:txns.tab.all') },
  ];
  const url = useTxnUrlState();
  const { panel, openEdit, closePanel } = usePanelParam();
  const canEdit = usePermission('statement.edit');
  const canApprove = usePermission('statement.approve');
  const canCreateVouchers = usePermission('accounting.create');
  const canDeleteVouchers = usePermission('accounting.delete');
  const canPost = canApprove && canCreateVouchers;
  const canUnpost = canApprove && canDeleteVouchers;
  const summary = useStatementSummary().data;

  const filter = useMemo(() => toApiFilter(url.assignment, url.search, url.fields, url.posting), [url.assignment, url.search, url.fields, url.posting]);
  const presetPartyId = url.fields.detectedPartyId && url.fields.detectedPartyId !== 'none' ? url.fields.detectedPartyId : undefined;
  // Same arguments as the table's own query, so React Query serves it from one request.
  const txnCount = useStatementTxns({
    ...filter,
    page: url.page,
    pageSize: url.pageSize,
    ...(url.sort ? { sort: `${url.sort.key}:${url.sort.dir}` } : {}),
  }).data?.total;
  const resultCount = txnCount === undefined ? undefined : t('statement:txns.resultCount', { count: txnCount, n: formatCount(txnCount) });
  const unassignedTab = url.assignment === 'unassigned';
  const postingTabOptions = [
    { value: 'all', label: t('statement:posting.filter.all') },
    { value: 'unposted', label: t('statement:posting.filter.unposted') },
    { value: 'posted', label: t('statement:posting.filter.posted') },
  ];
  // Unassigned tab: assigning. Assigned and All tabs: posting and unposting.
  const selectable = unassignedTab
    ? canEdit && url.fields.flags !== 'duplicate'
    : (canPost || canUnpost) && url.fields.flags !== 'duplicate';

  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        aria-label={t('statement:txns.tab.label')}
        options={tabOptions}
        value={url.assignment}
        onValueChange={(v) => url.setAssignment(v as TxnAssignmentTab)}
        className="self-start"
      />
      {unassignedTab ? (
        <Can permission="statement.edit">
          <div className="empty:hidden">
            <SortBankLines />
          </div>
        </Can>
      ) : null}
      {!unassignedTab ? (
        <SegmentedControl
          aria-label={t('statement:posting.filter.label')}
          options={postingTabOptions}
          value={url.posting}
          onValueChange={(v) => url.setPosting(v as TxnPostingTab)}
          className="self-start"
        />
      ) : null}

      <StatementFilterBar
        fields={url.fields}
        onApply={url.applyFields}
        searchInput={url.searchInput}
        onSearchChange={url.setSearchInput}
        unidentifiedCount={summary?.unidentifiedUnassignedCount}
        resultCount={resultCount}
      />

      <StatementReviewTable
        filter={filter}
        page={url.page}
        pageSize={url.pageSize}
        sort={url.sort}
        onPageChange={url.setPage}
        onPageSizeChange={url.setPageSize}
        onSortChange={url.setSort}
        showAssignedTo={url.assignment !== 'unassigned'}
        selectable={selectable}
        onOpenTxn={openEdit}
        hint={
          url.fields.flags === 'duplicate' ? (
            <span>{t('statement:txns.tab.hint')}</span>
          ) : undefined
        }
        renderActions={(selection) =>
          unassignedTab ? (
            <Can permission="statement.edit">
              <AssignAction selection={selection} presetPartyId={presetPartyId} />
            </Can>
          ) : (
            <>
              <UnpostAction selection={selection} />
              <PostStatementTxnsAction selection={selection.selection} count={selection.count} onPosted={selection.clear} />
            </>
          )
        }
        emptyState={
          <EmptyState
            title={url.assignment === 'unassigned' ? t('statement:txns.empty.unassigned') : t('statement:txns.empty.noMatch')}
            description={t('statement:txns.empty.body')}
            action={
              <Button asChild variant="secondary">
                <Link to="/statement/uploads">{t('statement:txns.empty.goUploads')}</Link>
              </Button>
            }
          />
        }
      />

      <StatementTxnDetailPanel txnId={panel?.mode === 'edit' ? panel.id : null} onClose={closePanel} />
    </div>
  );
}
