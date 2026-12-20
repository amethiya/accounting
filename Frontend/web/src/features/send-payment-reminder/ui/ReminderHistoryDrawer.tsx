import type { ReminderStatus, ReminderView } from '@books/shared';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';

import { useReminderDetail, useReminders } from '../../../entities/payment-tracking/index.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../../shared/lib/dates.js';
import { formatMoney } from '../../../shared/lib/money.js';
import {
  Alert,
  Button,
  EmptyState,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
  StatusChip,
} from '../../../shared/ui/index.js';
import type { StatusChipTone } from '../../../shared/ui/index.js';

const TONE: Record<ReminderStatus, StatusChipTone> = { queued: 'info', sent: 'success', failed: 'danger' };

export function ReminderStatusChip({ status }: { status: ReminderStatus }) {
  const { t } = useAppTranslation('enums');
  return <StatusChip tone={TONE[status]}>{t(`reminderStatus.${status}`)}</StatusChip>;
}

export interface ReminderHistoryDrawerProps {
  party: { id: string; name: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** "Reminders" of one party (T-1727 D2): who sent what and when; a row opens the message and the table as it was sent. */
export function ReminderHistoryDrawer({ party, open, onOpenChange }: ReminderHistoryDrawerProps) {
  const { t } = useAppTranslation('reports');
  const [selected, setSelected] = useState<string | null>(null);
  const list = useReminders({ partyId: party.id, pageSize: 50 }, open);
  const detail = useReminderDetail(open ? selected : null);

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) setSelected(null);
        onOpenChange(next);
      }}
    >
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{t('reminders.history.title', { party: party.name })}</SheetTitle>
          <SheetDescription>{t('reminders.history.description')}</SheetDescription>
        </SheetHeader>
        <SheetBody>
          {selected ? (
            <div className="flex flex-col gap-4">
              <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setSelected(null)}>
                <ArrowLeft aria-hidden="true" className="h-4 w-4" />
                {t('reminders.history.back')}
              </Button>
              {detail.isLoading ? (
                <Skeleton className="h-48 w-full" />
              ) : detail.error ? (
                <Alert tone="danger" title={translateApiError(detail.error)} />
              ) : detail.data ? (
                <article className="flex flex-col gap-4" aria-label={detail.data.subject}>
                  <header className="flex flex-col gap-1">
                    <h3 className="text-base font-semibold text-text">{detail.data.subject}</h3>
                    <div className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
                      <ReminderStatusChip status={detail.data.status} />
                      <span>{formatDateTime(detail.data.createdAt)}</span>
                      <span>{t('reminders.history.by', { name: detail.data.createdBy.fullName })}</span>
                    </div>
                    <p className="text-sm text-text-muted">{t('reminders.history.to', { to: detail.data.to.join(', ') })}</p>
                    {detail.data.failureCode ? <p className="text-sm text-danger">{t('reminders.history.failed')}</p> : null}
                  </header>
                  <p className="whitespace-pre-wrap rounded-lg border border-border bg-surface-muted p-3 text-sm text-text">{detail.data.body}</p>
                  {detail.data.openItemsSnapshot ? (
                    <div className="overflow-x-auto rounded-lg border border-border">
                      <table className="w-full text-sm">
                        <caption className="sr-only">{t('reminders.send.itemsTitle')}</caption>
                        <thead className="bg-surface-muted text-xs uppercase tracking-wide text-text-muted">
                          <tr>
                            <th scope="col" className="px-3 py-2 text-left font-medium">{t('outstanding.col.number')}</th>
                            <th scope="col" className="px-3 py-2 text-left font-medium">{t('outstanding.col.dueDate')}</th>
                            <th scope="col" className="px-3 py-2 text-right font-medium">{t('outstanding.col.balance')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {detail.data.openItemsSnapshot.items.map((item) => (
                            <tr key={`${item.targetType}:${item.targetId}`}>
                              <td className="px-3 py-2">{item.number ?? '-'}</td>
                              <td className="whitespace-nowrap px-3 py-2 tabular-nums">{item.dueDate ? formatDate(item.dueDate) : '-'}</td>
                              <td className="px-3 py-2 text-right tabular-nums">{formatMoney(item.balance)}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="border-t border-border-strong font-semibold">
                            <th scope="row" colSpan={2} className="px-3 py-2 text-left">{t('reminders.send.total')}</th>
                            <td className="px-3 py-2 text-right tabular-nums">{formatMoney(detail.data.openItemsSnapshot.total)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  ) : (
                    <p className="text-sm text-text-muted">{t('reminders.history.noTable')}</p>
                  )}
                </article>
              ) : null}
            </div>
          ) : list.isLoading ? (
            <div className="flex flex-col gap-3" aria-busy="true">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : list.error ? (
            <Alert tone="danger" title={translateApiError(list.error)} />
          ) : list.data && list.data.data.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {list.data.data.map((row: ReminderView) => (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(row.id)}
                    className="flex w-full flex-col gap-1 rounded-lg border border-border bg-surface p-3 text-left transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-text">{row.subject}</span>
                      <ReminderStatusChip status={row.status} />
                    </span>
                    <span className="text-xs text-text-muted">
                      {formatDateTime(row.createdAt)} - {t('reminders.history.by', { name: row.createdBy.fullName })}
                    </span>
                    <span className="truncate text-xs text-text-muted">{row.to.join(', ')}</span>
                    <span className="text-xs tabular-nums text-text-muted">{t('reminders.history.totalDue', { amount: formatMoney(row.totalDue) })}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState variant="inline" title={t('reminders.history.emptyTitle')} description={t('reminders.history.emptyBody')} />
          )}
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
