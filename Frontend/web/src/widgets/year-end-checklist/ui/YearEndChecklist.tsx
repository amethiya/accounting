import type { YearEndCheck, YearEndCheckSeverity } from '@books/shared';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { yearEndLinkTo } from '../../../entities/financial-year/index.js';
import { useYearEndTranslation } from '../../../shared/i18n/index.js';
import { formatMoney } from '../../../shared/lib/money.js';
import { Button, Checkbox, SectionCard, cn } from '../../../shared/ui/index.js';

const GROUPS: readonly { severity: YearEndCheckSeverity; icon: typeof Info; tone: string }[] = [
  { severity: 'blocker', icon: AlertCircle, tone: 'text-danger' },
  { severity: 'warning', icon: AlertTriangle, tone: 'text-warning' },
  { severity: 'info', icon: Info, tone: 'text-info' },
];

export interface YearEndChecklistProps {
  checks: readonly YearEndCheck[];
  /** Codes ticked as reviewed. */
  acknowledged: ReadonlySet<string>;
  onAcknowledge: (code: string, reviewed: boolean) => void;
  /** False shows the list without tick boxes (no approval right, or a firm manages the books). */
  canAct: boolean;
  checking: boolean;
  onRecheck: () => void;
}

function CheckRow({ check, icon: Icon, tone, children }: { check: YearEndCheck; icon: typeof Info; tone: string; children?: ReactNode }) {
  const { t } = useYearEndTranslation();
  const label = check.link?.params['label'];
  return (
    <li className="flex items-start gap-3 py-3">
      <Icon aria-hidden="true" className={cn('mt-0.5 h-5 w-5 shrink-0', tone)} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-sm font-medium text-text">
          {t(`yearEnd:check.${check.code}.title`)}
          {check.count > 1 || check.detail ? <span className="ml-1.5 tabular-nums text-text-muted">({check.count})</span> : null}
          {check.amount ? <span className="ml-1.5 whitespace-nowrap tabular-nums">{formatMoney(check.amount)}</span> : null}
        </p>
        <p className="text-sm text-text-muted">{t(`yearEnd:check.${check.code}.detail`, { label: label ?? '' })}</p>
        {check.detail && check.detail.inReview > 0 ? (
          <p className="text-sm text-text-muted">{t('yearEnd:checklist.split', { inReview: check.detail.inReview, draft: check.detail.draft })}</p>
        ) : null}
        {children}
      </div>
      {check.link ? (
        <Button asChild size="sm" variant="outline" className="shrink-0">
          <Link to={yearEndLinkTo(check.link)} aria-label={t(check.severity === 'blocker' ? 'yearEnd:checklist.fixLabel' : 'yearEnd:checklist.viewLabel', { title: t(`yearEnd:check.${check.code}.title`) })}>
            {t(check.severity === 'blocker' ? 'yearEnd:checklist.fix' : 'yearEnd:checklist.view')}
          </Link>
        </Button>
      ) : null}
    </li>
  );
}

/** Must fix, review, for information: every module's findings for one year, each a click from its fix (T-2011 D3 step 1). */
export function YearEndChecklist({ checks, acknowledged, onAcknowledge, canAct, checking, onRecheck }: YearEndChecklistProps) {
  const { t } = useYearEndTranslation();
  return (
    <SectionCard
      title={t('yearEnd:checklist.title')}
      description={t('yearEnd:checklist.description')}
      actions={
        <Button type="button" size="sm" variant="outline" loading={checking} onClick={onRecheck}>
          {checking ? null : <RefreshCw aria-hidden="true" className="h-4 w-4" />}
          {t('yearEnd:checklist.recheck')}
        </Button>
      }
    >
      <div className="flex flex-col gap-5" aria-busy={checking}>
        {checks.some((c) => c.severity === 'blocker') ? null : (
          <p className="flex items-center gap-2 text-sm font-medium text-success" role="status">
            <CheckCircle2 aria-hidden="true" className="h-5 w-5" />
            {t('yearEnd:checklist.noBlockers')}
          </p>
        )}
        {GROUPS.map(({ severity, icon, tone }) => {
          const rows = checks.filter((c) => c.severity === severity);
          if (rows.length === 0) return null;
          const headingId = `year-end-${severity}`;
          return (
            <section key={severity} aria-labelledby={headingId}>
              <h4 id={headingId} className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                {t(`yearEnd:checklist.group.${severity}`)} ({rows.length})
              </h4>
              <ul className="divide-y divide-border">
                {rows.map((check) => (
                  <CheckRow key={`${check.module}:${check.code}`} check={check} icon={icon} tone={tone}>
                    {severity === 'warning' && canAct ? (
                      <Checkbox
                        label={t('yearEnd:checklist.reviewed')}
                        checked={acknowledged.has(check.code)}
                        onChange={(e) => onAcknowledge(check.code, e.target.checked)}
                      />
                    ) : null}
                  </CheckRow>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </SectionCard>
  );
}
