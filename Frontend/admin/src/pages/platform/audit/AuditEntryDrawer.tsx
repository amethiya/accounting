import { emailToLoginId } from '@books/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { AuditDiffTable } from './AuditDiffTable.js';
import { formatAuditTime, useAuditLabels } from './labels.js';
import { auditKeys, getAuditEntry } from '../../../shared/api/audit.js';
import { ApiError } from '../../../shared/api/client.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { Alert, Button, CardSkeleton, DescriptionList, Drawer, Skeleton } from '../../../shared/ui/index.js';

export interface AuditEntryDrawerProps {
  /** The open entry's id; null closes the drawer. */
  entryId: string | null;
  platform: boolean;
  onClose: () => void;
  onPrevious?: (() => void) | undefined;
  onNext?: (() => void) | undefined;
  /** Narrows the list to every change made by the same request. */
  onShowSameRequest: (requestId: string) => void;
  onFilterCompany: (companyId: string) => void;
}

const mono = (value: string) => <span className="break-all font-mono text-xs">{value}</span>;

/**
 * The right-side detail view (D4): metadata, the field-by-field diff, the "details hidden" notice for customer-company
 * entries, same-action link and previous/next. Radix traps focus and closes on Esc.
 */
export function AuditEntryDrawer({ entryId, platform, onClose, onPrevious, onNext, onShowSameRequest, onFilterCompany }: AuditEntryDrawerProps) {
  const { t, i18n } = useAppTranslation('audit');
  const labels = useAuditLabels();
  const query = useQuery({
    queryKey: auditKeys.detail(entryId ?? ''),
    queryFn: ({ signal }) => getAuditEntry(entryId ?? '', signal),
    enabled: entryId !== null,
    retry: false,
  });
  const detail = query.data;
  const entry = detail?.entry;

  const items = entry
    ? [
        { label: t('meta.user'), value: entry.actor ? (entry.actor.name ?? entry.actor.email ?? t('system')) : t('system') },
        ...(entry.actor?.email ? [{ label: t('meta.email'), value: emailToLoginId(entry.actor.email) }] : []),
        ...(entry.actorIp ? [{ label: t('meta.ip'), value: mono(entry.actorIp) }] : []),
        { label: t('meta.scope'), value: labels.scope(entry.scopeType) },
        ...(platform && entry.companyId
          ? [
              {
                label: t('meta.company'),
                value: (
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="break-words">{entry.companyName ?? entry.companyId}</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => onFilterCompany(entry.companyId as string)}>
                      {t('filter.filterCompany')}
                    </Button>
                  </span>
                ),
              },
            ]
          : []),
        ...(entry.entityType || entry.entityId
          ? [
              {
                label: t('meta.record'),
                value: (
                  <span className="flex flex-col gap-0.5">
                    <span>{labels.entityType(entry.entityType)}</span>
                    {entry.entityId ? mono(entry.entityId) : null}
                  </span>
                ),
              },
            ]
          : []),
        ...(entry.requestId ? [{ label: t('meta.requestId'), value: mono(entry.requestId) }] : []),
      ]
    : [];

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
        </div>
      ) : null}
    </Drawer>
  );
}
