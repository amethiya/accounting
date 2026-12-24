import type { VoucherWriteView } from '@books/shared';
import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { MANUAL_VOUCHER_DOCUMENT, useReviewStatus } from '../../entities/review-item/index.js';
import { VoucherNumber, isManualType, moduleLabel, readJournalPrefillState, useVoucher } from '../../entities/voucher/index.js';
import { enumLabel, useReviewTranslation } from '../../shared/i18n/index.js';
import { ApiErrorState, Button, EmptyState, PageHeader, Skeleton, toast } from '../../shared/ui/index.js';
import { VoucherEntry } from '../../widgets/voucher-entry/index.js';
import type { EntryDoneExtra, EntryOutcome } from '../../widgets/voucher-entry/index.js';

const BACK_CLASS =
  'inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** `/accounting/vouchers/new?type=<type>` and `/accounting/vouchers/:id/edit` (T-0805): the keyboard-first entry form. */
export function VoucherEntryPage() {
  const { id } = useParams();
  const { t } = useReviewTranslation();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const location = useLocation();
  // A write-off journal started from Settle balance (T-4214 D4) arrives with starting values and the document it settles.
  const { prefill, settle } = readJournalPrefillState(location.state);
  const voucherQuery = useVoucher(id ?? null);
  // A draft the reviewer holds is not the author's to edit (T-1005 D6): ask the server what is offered before showing the form.
  const draftId = voucherQuery.data?.status === 'draft' && voucherQuery.data.ownerModule === null ? voucherQuery.data.id : null;
  const reviewStatus = useReviewStatus(MANUAL_VOUCHER_DOCUMENT, draftId);
  const lockedByReview = draftId !== null && reviewStatus.data !== undefined && reviewStatus.data.capabilities.editMode === null;
  const lockedMessage = reviewStatus.data?.capabilities.canWithdraw ? t('review:page.withdrawFirst') : t('review:page.withReviewer');
  // The form is rebuilt only on an explicit reload (a version conflict), never when a save refreshes the cache mid-flow.
  const [reloads, setReloads] = useState(0);

  function done(result: VoucherWriteView, outcome: EntryOutcome, extra?: EntryDoneExtra) {
    void navigate(`/accounting/vouchers/${result.id}`, { state: { warnings: result.warnings, outcome, changedId: result.id, ...(settle ? { settle } : {}), ...extra } });
  }
  useEffect(() => {
    if (!lockedByReview || !id) return;
    toast({ tone: 'info', title: lockedMessage });
    void navigate(`/accounting/vouchers/${id}`, { replace: true });
  }, [lockedByReview, lockedMessage, id, navigate]);

  const back = id ? `/accounting/vouchers/${id}` : '/accounting/vouchers';

  if (!id) {
    const requested = search.get('type');
    const type = isManualType(requested) ? requested : 'journal';
    return (
      <div className="flex flex-col gap-4">
        <Link to="/accounting/vouchers" className={`${BACK_CLASS} max-md:hidden`}>
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          {t('accounting:viewer.back')}
        </Link>
        <PageHeader
          title={t('accounting:entry.title.new', { type: enumLabel(t, 'voucherType', type) })}
          description={t('accounting:entry.description.create')}
        />
        <VoucherEntry
          mode="create"
          type={type}
          prefill={prefill}
          onTypeChange={(next) => setSearch({ type: next }, { replace: true })}
          onDone={done}
          onCancel={() => void navigate(back)}
        />
      </div>
    );
  }

  if (voucherQuery.error) {
    return <ApiErrorState error={voucherQuery.error} onRetry={() => void voucherQuery.refetch()} what={t('accounting:viewer.what')} />;
  }
  if (reviewStatus.error) {
    return <ApiErrorState error={reviewStatus.error} onRetry={() => void reviewStatus.refetch()} what={t('review:panel.label')} />;
  }
  const voucher = voucherQuery.data;
  if (!voucher || (draftId !== null && reviewStatus.data === undefined) || lockedByReview) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const blocked =
    voucher.ownerModule !== null
      ? t('accounting:entry.blocked.source', { module: moduleLabel(t, voucher.ownerModule) })
      : voucher.status !== 'draft' && voucher.status !== 'posted'
        ? t('accounting:entry.blocked.status')
        : !voucher.editable
          ? voucher.reversedByVoucherId
            ? t('accounting:entry.blocked.reversed')
            : t('accounting:entry.blocked.locked')
          : null;
  if (blocked) {
    return (
      <EmptyState
        title={blocked}
        action={
          <Button asChild variant="secondary">
            <Link to={back}>{t('accounting:entry.blocked.back')}</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Link to={back} className={`${BACK_CLASS} max-md:hidden`}>
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t('accounting:viewer.backToVoucher')}
      </Link>
      <PageHeader
        title={t('accounting:entry.title.edit', { type: enumLabel(t, 'voucherType', voucher.type) })}
        description={voucher.status === 'posted' ? t('accounting:entry.description.posted') : t('accounting:entry.description.draft')}
        actions={<VoucherNumber number={voucher.number} />}
      />
      <VoucherEntry
        key={`${voucher.id}-${reloads}`}
        mode="edit"
        type={voucher.type}
        voucher={voucher}
        onDone={done}
        onCancel={() => void navigate(back)}
        onReload={() => void voucherQuery.refetch().then(() => setReloads((n) => n + 1))}
      />
    </div>
  );
}
