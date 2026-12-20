import type { GstReadinessView, ReadinessCheck, ReadinessSeverity } from '@books/shared';
import { CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';

import { ReadinessSeverityIcon, readinessFixes } from '../../../entities/gst/index.js';
import { enumLabel, useGstTranslation } from '../../../shared/i18n/index.js';
import { SectionCard, StatusChip } from '../../../shared/ui/index.js';

const GROUPS: ReadinessSeverity[] = ['error', 'warning', 'info'];
const LINK =
  'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const SHOWN_FIXES = 3;

function CheckRow({ check, period }: { check: ReadinessCheck; period: string }) {
  const { t } = useGstTranslation();
  const fixes = readinessFixes(check, period);
  const extra = Math.max(0, fixes.length - SHOWN_FIXES);
  return (
    <li className="flex items-start gap-3 py-3">
      <ReadinessSeverityIcon severity={check.severity} className="mt-0.5" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-sm font-medium text-text">
          {enumLabel(t, 'gstReadinessCode', check.code)}
          <span className="ml-2 tabular-nums text-text-muted">{t('gst:readiness.count', { count: check.count })}</span>
        </p>
        <p className="text-sm text-text-muted">{t(`gst:readiness.explain.${check.code}`)}</p>
        {fixes.length > 0 ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            {fixes.slice(0, SHOWN_FIXES).map((fix) => (
              <Link key={fix.key} to={fix.to} className={LINK}>
                {fix.label ? `${t('gst:readiness.fix')} ${fix.label}` : t('gst:readiness.fix')}
              </Link>
            ))}
            {extra > 0 ? <span className="text-text-muted">{t('gst:readiness.sampleMore', { count: extra })}</span> : null}
          </p>
        ) : null}
      </div>
    </li>
  );
}

/** Errors / Warnings / Info with the fix for each (T-1911 D3 part 2). */
export function GstReadinessChecklist({ readiness }: { readiness: GstReadinessView }) {
  const { t } = useGstTranslation();
  const errors = readiness.checks.filter((c) => c.severity === 'error');
  const ready = errors.length === 0;
  return (
    <SectionCard
      title={t('gst:readiness.title')}
      description={t('gst:readiness.description')}
      actions={
        ready ? (
          <StatusChip tone="success">
            <CheckCircle2 aria-hidden="true" className="size-3.5" />
            {t('gst:readiness.readyTitle')}
          </StatusChip>
        ) : null
      }
    >
      <div className="flex flex-col gap-4">
        {ready ? <p className="text-sm text-success">{t('gst:readiness.readyHint')}</p> : null}
        {GROUPS.map((severity) => {
          const checks = readiness.checks.filter((c) => c.severity === severity);
          if (checks.length === 0) return null;
          return (
            <section key={severity} aria-label={enumLabel(t, 'gstReadinessSeverity', severity)}>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                {enumLabel(t, 'gstReadinessSeverity', severity)} ({checks.length})
              </h4>
              <ul className="divide-y divide-border">
                {checks.map((check) => (
                  <CheckRow key={check.code} check={check} period={readiness.period} />
                ))}
              </ul>
            </section>
          );
        })}
        {readiness.checks.length === 0 ? <p className="text-sm text-text-muted">{t('gst:readiness.noInfo')}</p> : null}
      </div>
    </SectionCard>
  );
}
