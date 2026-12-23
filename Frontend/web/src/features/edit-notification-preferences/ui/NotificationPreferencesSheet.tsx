import type { NotificationPreferencesView, NotificationTopic } from '@books/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { getNotificationPreferences, notificationKeys, updateNotificationPreferences } from '../../../shared/api/notifications.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import {
  Alert,
  Button,
  Checkbox,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Skeleton,
  toast,
} from '../../../shared/ui/index.js';

type Rows = NotificationPreferencesView['preferences'];

export interface NotificationPreferencesSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** "Choose alerts": one row per kind of alert, with a tick for the app and a tick for email. */
export function NotificationPreferencesSheet({ open, onOpenChange }: NotificationPreferencesSheetProps) {
  const { t } = useAppTranslation(['notifications', 'common']);
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: notificationKeys.preferences, queryFn: ({ signal }) => getNotificationPreferences(signal), enabled: open, staleTime: 0 });
  const [rows, setRows] = useState<Rows | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (query.data) setRows((current) => current ?? query.data.preferences);
  }, [query.data]);

  function change(topic: NotificationTopic, channel: 'inApp' | 'email', value: boolean) {
    setRows((current) => current?.map((row) => (row.topic === topic ? { ...row, [channel]: value } : row)) ?? null);
  }

  async function save() {
    if (!rows) return;
    setBusy(true);
    setError(null);
    try {
      queryClient.setQueryData(notificationKeys.preferences, await updateNotificationPreferences({ preferences: rows }));
      toast({ tone: 'success', title: t('notifications:preferences.saved') });
      onOpenChange(false);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const columns = [
    { channel: 'inApp', label: t('notifications:preferences.inApp') },
    { channel: 'email', label: t('notifications:preferences.email') },
  ] as const;

  return (
    <Sheet open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>{t('notifications:preferences.title')}</SheetTitle>
          <SheetDescription>{t('notifications:preferences.description')}</SheetDescription>
        </SheetHeader>
        <SheetBody>
          {error ? <Alert tone="danger" className="mb-4" title={translateApiError(error)} /> : null}
          {rows ? (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-text-muted">
                  <th scope="col" className="py-2 pr-2 font-medium">
                    {t('notifications:preferences.topic')}
                  </th>
                  {columns.map((column) => (
                    <th key={column.channel} scope="col" className="w-20 px-1 py-2 text-center font-medium">
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((row) => {
                  return (
                    <tr key={row.topic}>
                      <th scope="row" className="py-3 pr-2 text-left font-normal">
                        <span className="block font-medium text-text">
                          {t(`notifications:preferences.topics.${row.topic}.label`)}
                        </span>
                        <span className="block text-xs text-text-muted">{t(`notifications:preferences.topics.${row.topic}.hint`)}</span>
                      </th>
                      {columns.map((column) => (
                        <td key={column.channel} className="p-0 text-center align-middle">
                          {/* The label fills the cell, so the target is comfortable to tap. */}
                          <label className="flex min-h-11 cursor-pointer items-center justify-center">
                            <span className="sr-only">{`${t(`notifications:preferences.topics.${row.topic}.label`)}: ${column.label}`}</span>
                            <Checkbox checked={row[column.channel]} disabled={busy} onChange={(event) => change(row.topic, column.channel, event.target.checked)} />
                          </label>
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : query.isError ? (
            <Alert tone="danger" title={translateApiError(query.error)} />
          ) : (
            <div className="flex flex-col gap-3" aria-busy="true">
              {Array.from({ length: 7 }, (_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          )}
        </SheetBody>
        <SheetFooter>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="button" loading={busy} disabled={!rows} onClick={() => void save()}>
            {t('notifications:preferences.save')}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
