import type { StatementPartyResponse, StatementSide } from '@books/shared';
import { ArrowDownToLine, ArrowLeft, ArrowUpFromLine, CheckCircle2, ListChecks } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { LinkedToCell, useStatementParty } from '../../entities/statement-party/index.js';
import { ExportStatementLedger } from '../../features/export-statement-ledger/index.js';
import {
  AddToMastersAction,
  LinkMastersParty,
  MergePartyAction,
  RenamePartyForm,
  UnlinkMastersParty,
} from '../../features/manage-statement-party/index.js';
import { RemovePartyLedger, SettlePartyLedger } from '../../features/settle-statement-party-ledger/index.js';
import { UnassignTxnsAction } from '../../features/unassign-statement-txns/index.js';
import { ApiError } from '../../shared/api/client.js';
import { usePanelParam } from '../../shared/hooks/usePanelParam.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useStatementTranslation } from '../../shared/i18n/index.js';
import { formatCount } from '../../shared/lib/format-count.js';
import { formatMoney } from '../../shared/lib/money.js';
import { usePageCrumb } from '../../shared/lib/page-crumb.js';
import {
  Alert,
  ApiErrorState,
  Badge,
  BREAKPOINTS,
  Button,
  EmptyState,
  Skeleton,
  StatCard,
  TabNav,
  TabNavItem,
  useMediaQuery,
} from '../../shared/ui/index.js';
import type { SortState } from '../../shared/ui/index.js';
import { StatementReviewTable } from '../../widgets/statement-review-table/index.js';
import { StatementTxnDetailPanel } from '../../widgets/statement-txn-detail-panel/index.js';

const SIDES = ['purchase', 'sales'] as const;

const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** One side of the party's assigned rows, with its own total, pagination, selection and "Remove from party". */
function SideSection({ party, side, onOpenTxn }: { party: StatementPartyResponse; side: StatementSide; onOpenTxn: (id: string) => void }) {
  const { t } = useStatementTranslation();
  const canEdit = usePermission('statement.edit');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sort, setSort] = useState<SortState | null>(null);
  const filter = useMemo(
    () => ({ assignment: 'assigned' as const, assignedPartyId: party.id, side }),
    [party.id, side],
  );

  return (
    <section aria-labelledby={`side-${side}`} className="flex min-w-0 flex-1 flex-col gap-3">
      <h3 id={`side-${side}`} className="text-md font-semibold text-text">
        {t(`statement:parties.detail.sectionTitle.${side}`)}
      </h3>
      <StatementReviewTable
        filter={filter}
        page={page}
        pageSize={pageSize}
        sort={sort}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        onSortChange={(next) => {
          setSort(next);
          setPage(1);
        }}
        showAssignedTo={false}
        selectable={canEdit}
        onOpenTxn={onOpenTxn}
        emptyState={
          <EmptyState title={t('statement:parties.detail.emptySide', { context: side })} description={t('statement:parties.detail.emptySideBody')} />
        }
        renderActions={(selection) => (
          <UnassignTxnsAction
            fromPartyId={party.id}
            selection={selection.selection}
            count={selection.count}
            onDone={selection.clear}
            disabledReason={selection.postedCount > 0 ? t('statement:posting.locked.removeFromParty') : undefined}
          />
        )}
      />
    </section>
  );
}

function PartyBody({ party }: { party: StatementPartyResponse }) {
  const { t } = useStatementTranslation();
  const isWide = useMediaQuery(BREAKPOINTS.lg);
  const [section, setSection] = useState<StatementSide>('purchase');
  const { panel, openEdit, closePanel } = usePanelParam();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Button asChild variant="ghost" size="sm" className="self-start">
          <Link to="/statement/parties">
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            {t('statement:parties.detail.back')}
          </Link>
        </Button>
        <RenamePartyForm party={party} />

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <LinkedToCell party={party} />
          {party.linkSource === 'created' ? <Badge variant="info">{t('statement:parties.detail.createdByStatement')}</Badge> : null}
          <UnlinkMastersParty party={party} />
          <RemovePartyLedger party={party} />
        </div>
        <LinkMastersParty party={party} />
        <SettlePartyLedger party={party} />
        {party.aliases.length > 0 ? (
          <p className="break-words text-sm text-text-muted">{t('statement:parties.detail.alsoSeenAs', { names: party.aliases.join(', ') })}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <AddToMastersAction party={party} />
          <MergePartyAction party={party} />
          <ExportStatementLedger scope={{ kind: 'party', partyId: party.id }} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard tone="info"
          icon={ListChecks}
          label={t('statement:parties.detail.stat.lines')}
          value={formatCount(party.assignedCount + party.unassignedCount)}
          description={t('statement:parties.detail.stat.linesHint')}
        />
        <StatCard tone="success"
          icon={CheckCircle2}
          label={t('statement:parties.detail.stat.assigned')}
          value={formatCount(party.assignedCount)}
          description={t('statement:parties.detail.stat.assignedHint', { n: formatCount(party.unassignedCount) })}
        />
        <StatCard tone="warning"
          icon={ArrowUpFromLine}
          label={t('statement:parties.detail.stat.purchase')}
          value={formatMoney(party.purchaseTotal)}
          description={t('statement:parties.detail.stat.totalHint')}
        />
        <StatCard tone="success"
          icon={ArrowDownToLine}
          label={t('statement:parties.detail.stat.sales')}
          value={formatMoney(party.salesTotal)}
          description={t('statement:parties.detail.stat.totalHint')}
        />
      </div>

      {party.unassignedCount > 0 ? (
        <Alert
          tone="info"
          title={t('statement:parties.detail.unassignedAlert', { count: party.unassignedCount, n: formatCount(party.unassignedCount) })}
          description={
            <Link to={`/statement/transactions?detectedPartyId=${party.id}`} className={LINK_CLASS}>
              {t('statement:parties.detail.review')}
            </Link>
          }
        />
      ) : null}

      {isWide ? (
        <div className="flex gap-6">
          <SideSection party={party} side="purchase" onOpenTxn={openEdit} />
          <SideSection party={party} side="sales" onOpenTxn={openEdit} />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <TabNav>
            {SIDES.map((side) => (
              <TabNavItem key={side} asChild active={section === side}>
                <button type="button" onClick={() => setSection(side)}>
                  {t(`statement:parties.detail.sectionTitle.${side}`)}
                </button>
              </TabNavItem>
            ))}
          </TabNav>
          <SideSection key={section} party={party} side={section} onOpenTxn={openEdit} />
        </div>
      )}

      <StatementTxnDetailPanel txnId={panel?.mode === 'edit' ? panel.id : null} onClose={closePanel} />
    </div>
  );
}

function MergedNotice({ party }: { party: StatementPartyResponse }) {
  const { t } = useStatementTranslation();
  const target = useStatementParty(party.mergedIntoId);
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <EmptyState
        title={t('statement:parties.detail.merged.title', { target: target.data?.name ?? t('statement:parties.detail.merged.fallbackTarget') })}
        description={t('statement:parties.detail.merged.description', { name: party.name })}
        action={
          party.mergedIntoId ? (
            <Button asChild>
              <Link to={`/statement/parties/${party.mergedIntoId}`}>
                {t('statement:parties.detail.merged.go', { target: target.data?.name ?? t('statement:parties.detail.merged.fallbackGo') })}
              </Link>
            </Button>
          ) : undefined
        }
      />
    </div>
  );
}

/** `/statement/parties/:id`: one party with its two sides, Masters link controls, rename and merge (T-0411 WP-D). */
export function PartyDetailPage() {
  const { t } = useStatementTranslation();
  const { id } = useParams<{ id: string }>();
  const query = useStatementParty(id ?? null);
  usePageCrumb(query.data?.name);

  if (query.isLoading) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-7 w-1/3" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (query.error instanceof ApiError && query.error.status === 404) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <EmptyState
          title={t('statement:parties.detail.notFound')}
          action={
            <Button asChild variant="secondary">
              <Link to="/statement/parties">{t('statement:parties.detail.backToParties')}</Link>
            </Button>
          }
        />
      </div>
    );
  }
  if (query.error || !query.data) {
    return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('statement:parties.detail.what')} />;
  }
  if (query.data.status === 'merged') {
    return <MergedNotice party={query.data} />;
  }
  return <PartyBody party={query.data} />;
}
