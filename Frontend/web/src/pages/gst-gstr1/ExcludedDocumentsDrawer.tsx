import type { GstReadinessView, ReadinessCheck, ReadinessSample } from '@books/shared';
import { Link } from 'react-router-dom';

import { readinessFixes } from '../../entities/gst/index.js';
import { useGstTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { Drawer } from '../../shared/ui/index.js';

const LINK =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function sampleTo(sample: ReadinessSample): string | null {
  if (!sample.id) return null;
  return sample.kind === 'credit_note' ? `/sales/credit-notes/${sample.id}` : `/sales/invoices/${sample.id}`;
}

function Group({ check, kind, period }: { check: ReadinessCheck | undefined; kind: 'late_credit_note' | 'pending_documents'; period: string }) {
  const { t } = useGstTranslation();
  if (!check) {
    return <p className="text-sm text-text-muted">{t(`gst:excluded.${kind}.none`)}</p>;
  }
  // The API names the late credit notes but only counts pending documents, so those link to the draft list for the period.
  if (check.sample.length === 0) {
    const fixes = readinessFixes(check, period);
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-text-muted">{t(`gst:excluded.${kind}.explain`)}</p>
        <p className="text-sm text-text">
          {kind === 'pending_documents' ? t('gst:excluded.pending_documents.count', { count: check.count }) : null}{' '}
          {fixes.map((fix) => (
            <Link key={fix.key} to={fix.to} className={LINK}>
              {t('gst:excluded.pending_documents.view')}
            </Link>
          ))}
        </p>
      </div>
    );
  }
  const more = Math.max(0, check.count - check.sample.length);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-text-muted">{t(`gst:excluded.${kind}.explain`)}</p>
      <ul className="divide-y divide-border rounded-md border border-border">
        {check.sample.map((sample) => {
          const to = sampleTo(sample);
          return (
            <li key={`${sample.kind}:${sample.id ?? sample.label}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2 text-sm">
              {to ? (
                <Link to={to} className={LINK}>
                  {sample.label}
                </Link>
              ) : (
                <span className="font-medium text-text">{sample.label}</span>
              )}
              <span className="text-text-muted">
                {sample.date ? formatDate(sample.date) : ''}
                {kind === 'late_credit_note' && sample.detail ? ` · ${t('gst:excluded.late_credit_note.deadline', { date: formatDate(sample.detail) })}` : ''}
              </span>
            </li>
          );
        })}
      </ul>
      {more > 0 ? <p className="text-sm text-text-muted">{t('gst:readiness.sampleMore', { count: more })}</p> : null}
    </div>
  );
}

export interface ExcludedDocumentsDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  readiness: GstReadinessView | undefined;
}

/** "Not in this return" (T-1912 D6, Q-GST-16 A): late credit notes with the deadline missed, and drafts or documents in review. */
export function ExcludedDocumentsDrawer({ open, onOpenChange, readiness }: ExcludedDocumentsDrawerProps) {
  const { t } = useGstTranslation();
  const period = readiness?.period ?? '';
  const late = readiness?.checks.find((c) => c.code === 'late_credit_note');
  const pending = readiness?.checks.find((c) => c.code === 'pending_documents');
  return (
    <Drawer open={open} onOpenChange={onOpenChange} title={t('gst:excluded.title')} description={t('gst:excluded.description')} size="md">
      <div className="flex flex-col gap-6">
        <section aria-label={t('gst:excluded.late_credit_note.title')} className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-text">
            {t('gst:excluded.late_credit_note.title')}
            {late ? <span className="ml-2 tabular-nums text-text-muted">({late.count})</span> : null}
          </h3>
          <Group check={late} kind="late_credit_note" period={period} />
        </section>
        <section aria-label={t('gst:excluded.pending_documents.title')} className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-text">
            {t('gst:excluded.pending_documents.title')}
            {pending ? <span className="ml-2 tabular-nums text-text-muted">({pending.count})</span> : null}
          </h3>
          <Group check={pending} kind="pending_documents" period={period} />
        </section>
      </div>
    </Drawer>
  );
}
