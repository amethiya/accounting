import { QUEUE_SLA_MAX_HOURS, QUEUE_SLA_MIN_HOURS } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { useId, useState } from 'react';

import { useFirmId, useFirmReviewSettings } from '../../../entities/review-queue/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { practiceReviewKeys, updateFirmReviewSettings } from '../../../shared/api/practiceReview.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useReviewTranslation } from '../../../shared/i18n/index.js';
import { Button, Input, Label, toast } from '../../../shared/ui/index.js';

/**
 * The firm's review SLA in hours (Q-REV-12 A), shown in the inbox header. A `settings.edit` holder
 * at firm scope (the CA Owner) gets an inline editor; everyone else sees the number. A change
 * refreshes the over-SLA chips and counts, since those are computed against it.
 */
export function FirmSlaEditor() {
  const { t } = useReviewTranslation();
  const firmId = useFirmId();
  const canEdit = usePermission('settings.edit');
  const settings = useFirmReviewSettings();
  const queryClient = useQueryClient();
  const fieldId = useId();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (slaHours: number) =>
      updateFirmReviewSettings(firmId as string, { expectedVersion: settings.data?.version ?? 0, slaHours }),
    onSuccess: async (next) => {
      queryClient.setQueryData(practiceReviewKeys.settings(firmId as string), next);
      // The over-SLA flags on rows and the counts depend on the threshold: reload both.
      await queryClient.invalidateQueries({ queryKey: practiceReviewKeys.listAll(firmId as string) });
      await queryClient.invalidateQueries({ queryKey: practiceReviewKeys.summaryAll(firmId as string) });
      toast({ tone: 'success', title: t('review:inbox.sla.saved', { hours: next.slaHours }) });
      setEditing(false);
    },
    onError: (e) => {
      setError(translateApiError(e));
      // A conflict means someone else changed it: show their value.
      if (e instanceof ApiError && e.status === 409) void settings.refetch();
    },
  });

  if (!settings.data) return null;
  const hours = settings.data.slaHours;

  if (!editing) {
    return (
      <span className="inline-flex items-center gap-1 text-text-muted">
        {t('review:inbox.sla.label', { hours })}
        {canEdit ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={t('review:inbox.sla.edit')}
            onClick={() => {
              setValue(String(hours));
              setError(null);
              setEditing(true);
            }}
          >
            <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
          </Button>
        ) : null}
      </span>
    );
  }

  const parsed = /^\d{1,3}$/.test(value) ? Number(value) : NaN;
  const valid = Number.isInteger(parsed) && parsed >= QUEUE_SLA_MIN_HOURS && parsed <= QUEUE_SLA_MAX_HOURS;
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !mutation.isPending) {
          setError(null);
          mutation.mutate(parsed);
        }
      }}
    >
      <div className="flex flex-col gap-1">
        <Label htmlFor={fieldId}>{t('review:inbox.sla.field', { min: QUEUE_SLA_MIN_HOURS, max: QUEUE_SLA_MAX_HOURS })}</Label>
        <Input
          id={fieldId}
          inputMode="numeric"
          autoFocus
          value={value}
          className="h-8 w-24 text-sm"
          aria-invalid={!valid || error ? true : undefined}
          onChange={(e) => setValue(e.target.value.replace(/\D/g, '').slice(0, 3))}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setEditing(false);
            }
          }}
        />
      </div>
      <Button type="submit" size="sm" loading={mutation.isPending} disabled={!valid}>
        {t('common:actions.save')}
      </Button>
      <Button type="button" size="sm" variant="secondary" disabled={mutation.isPending} onClick={() => setEditing(false)}>
        {t('common:actions.cancel')}
      </Button>
      {error ? (
        <span role="alert" className="basis-full text-sm text-danger">
          {error}
        </span>
      ) : null}
    </form>
  );
}
