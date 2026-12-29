import { emailToLoginId } from '@books/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';

import { AuditDiffTable, formatAuditTime, useAuditDetail, useAuditLabels } from '../../../entities/audit-entry/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, CardSkeleton, DescriptionList, Drawer, Skeleton } from '../../../shared/ui/index.js';

export interface AuditEntryDrawerProps {
  /** The open entry's id; null closes the drawer. */
  entryId: string | null;
  onClose: () => void;
  onPrevious?: (() => void) | undefined;
  onNext?: (() => void) | undefined;
  /** Narrows the list to every change made by the same request (D4). */
  onShowSameRequest: (requestId: string) => void;
}

const mono = (value: string) => <span className="break-all font-mono text-xs">{value}</span>;

/** The right-side detail view (D4): who and when, the field-by-field diff, same-action link, previous/next. Radix traps focus and closes on Esc. */
export function AuditEntryDrawer({ entryId, onClose, onPrevious, onNext, onShowSameRequest }: AuditEntryDrawerProps) {
  const { t, i18n } = useAppTranslation('audit');
  const labels = useAuditLabels();
  const query = useAuditDetail(entryId);
  const canOpenVoucher = usePermission('accounting.view');
  const detail = query.data;
  const entry = detail?.entry;

  const items = entry
    ? [
        { label: t('meta.user'), value: entry.actor ? (entry.actor.name ?? entry.actor.email ?? t('system')) : t('system') },
        ...(entry.actor?.email ? [{ label: t('meta.email'), value: emailToLoginId(entry.actor.email) }] : []),
        ...(entry.actorIp ? [{ label: t('meta.ip'), value: mono(entry.actorIp) }] : []),
        { label: t('meta.recordType'), value: labels.entityType(entry.entityType) },
        ...(entry.entityId ? [{ label: t('meta.recordId'), value: mono(entry.entityId) }] : []),
        ...(entry.requestId ? [{ label: t('meta.requestId'), value: mono(entry.requestId) }] : []),
      ]
    : [];

  const voucherHref =
    entry && entry.entityType === 'voucher' && entry.entityId && canOpenVoucher ? `/accounting/vouchers/${encodeURIComponent(entry.entityId)}` : null;

  return (
    <Drawer
      open={entryId !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="md"
      title={entry ? labels.action(entry.action) : t('drawer.title')}
      description={entry ? formatAuditTime(entry.occurredAt, i18n.language, true) : t('drawer.loading')}
      footer={
        <div className="flex items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <Button type="button" variant="outline" onClick={onPrevious} disabled={!onPrevious}>
            <ChevronLeft aria-hidden="true" className="h-4 w-4" />
            {t('drawer.previous')}
          </Button>
          <Button type="button" variant="outline" onClick={onNext} disabled={!onNext}>
            {t('drawer.next')}
            <ChevronRight aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>
      }
    >
      {query.isPending && entryId !== null ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-6 w-1/2" />
          <CardSkeleton className="h-24" />
          <CardSkeleton className="h-32" />
        </div>
      ) : query.isError ? (
        <div className="flex flex-col gap-3">
          <Alert
            tone="danger"
            title={t('drawer.error')}
            description={query.error instanceof ApiError ? translateApiError(query.error) : t('drawer.errorHint')}
          />
          <Button type="button" variant="outline" className="w-fit" onClick={() => void query.refetch()}>
            {t('retry')}
          </Button>
        </div>
      ) : entry && detail ? (
        <div className="flex flex-col gap-6">
          <DescriptionList items={items} className="md:grid-cols-1" />

          <section aria-labelledby="audit-changes-heading" className="flex flex-col gap-2">
            <h3 id="audit-changes-heading" className="text-sm font-semibold text-text">
              {t('drawer.changes')}
            </h3>
            {entry.detailsHidden ? <Alert tone="info" title={t('detailsHidden.long')} /> : null}
            {detail.diff.length > 0 ? (
              <AuditDiffTable rows={detail.diff} />
            ) : entry.detailsHidden ? null : (
              <p className="text-sm text-text-muted">{t('drawer.noChanges')}</p>
            )}
          </section>

          {entry.requestId && detail.sameRequestCount > 0 ? (
            <Button type="button" variant="outline" className="w-fit" onClick={() => onShowSameRequest(entry.requestId as string)}>
              {t('drawer.sameRequest', { count: detail.sameRequestCount })}
            </Button>
          ) : null}

          {voucherHref ? (
            <Link
              to={voucherHref}
              className="w-fit text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t('drawer.openVoucher')}
            </Link>
          ) : null}
        </div>
      ) : null}
    </Drawer>
  );
}
