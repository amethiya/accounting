import type { YearEndOverview } from '@books/shared';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { JournalPreview } from './JournalPreview.js';
import { Stepper } from './Stepper.js';
import { ResultAmount, sharesProblem } from '../../../entities/financial-year/index.js';
import type { ShareDraft } from '../../../entities/financial-year/index.js';
import { CloseYearForm } from '../../../features/close-financial-year/index.js';
import { useYearEndTranslation } from '../../../shared/i18n/index.js';
import { formatDate } from '../../../shared/lib/dates.js';
import { cellAmount } from '../../../shared/lib/money.js';
import { Alert, Button, DescriptionList, SectionCard } from '../../../shared/ui/index.js';
import { ProfitTransferPanel } from '../../profit-transfer-panel/index.js';
import { YearEndChecklist } from '../../year-end-checklist/index.js';

export interface YearEndWizardProps {
  overview: YearEndOverview;
  checking: boolean;
  onRecheck: () => void;
  /** Holds the approval right and no accounting firm manages the books. Without it every step is read-only. */
  canAct: boolean;
}

/**
 * Close a year in guided steps (T-2011 D3). The step is in the URL, so Back works and a Fix link returns to the same
 * place; ticks and shares live here, and a link straight to a later step falls back to the first unfinished one.
 */
export function YearEndWizard({ overview, checking, onRecheck, canAct }: YearEndWizardProps) {
  const { t } = useYearEndTranslation();
  const [params, setParams] = useSearchParams();
  const [acknowledged, setAcknowledged] = useState<ReadonlySet<string>>(() => new Set());
  const [edited, setEdited] = useState<ShareDraft[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const { checks, target, result } = overview;
  const warnings = [...new Set(checks.filter((c) => c.severity === 'warning').map((c) => c.code))];
  const blockers = checks.filter((c) => c.severity === 'blocker').length;
  const unticked = warnings.filter((code) => !acknowledged.has(code)).length;
  const choosesShares = result?.kind !== 'nil' && (target.mode === 'capital_single' || target.mode === 'capital_split');
  // The server's suggestion until the user changes something.
  const shares: ShareDraft[] = edited ?? target.suggestion.map((s) => ({ ledgerId: s.ledgerId, sharePercent: s.sharePercent }));

  const checklistDone = blockers === 0 && unticked === 0;
  const transferDone = result !== null && (!choosesShares || sharesProblem(shares) === null);
  // Read-only viewers may look at the transfer step, but never reach the closing form.
  const reachable = !canAct ? 2 : !checklistDone ? 1 : !transferDone ? 2 : 3;
  const asked = Number.parseInt(params.get('step') ?? '1', 10) || 1;
  const step = Math.min(Math.max(asked, 1), reachable);

  const goTo = (next: number, replace = false) => {
    setNotice(null);
    setParams(
      (prev) => {
        const copy = new URLSearchParams(prev);
        if (next === 1) copy.delete('step');
        else copy.set('step', String(next));
        return copy;
      },
      { replace },
    );
  };

  const nextBlockedText = step === 1 && !checklistDone ? (blockers > 0 ? t('yearEnd:nav.fixFirst', { count: blockers }) : t('yearEnd:nav.tickFirst', { count: unticked })) : null;

  return (
    <div className="flex flex-col gap-5">
      <Stepper current={step} reachable={reachable} onSelect={goTo} />
      {notice ? <Alert tone="warning" title={notice} /> : null}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {step === 1 ? (
            <YearEndChecklist
              checks={checks}
              acknowledged={acknowledged}
              canAct={canAct}
              checking={checking}
              onRecheck={onRecheck}
              onAcknowledge={(code, reviewed) =>
                setAcknowledged((prev) => {
                  const next = new Set(prev);
                  if (reviewed) next.add(code);
                  else next.delete(code);
                  return next;
                })
              }
            />
          ) : null}
          {step === 2 ? <ProfitTransferPanel overview={overview} shares={shares} onSharesChange={setEdited} readOnly={!canAct} /> : null}
          {step === 3 ? (
            <>
              <JournalPreview overview={overview} shares={shares} />
              <CloseYearForm
                overview={overview}
                acknowledgeWarnings={warnings.filter((code) => acknowledged.has(code))}
                appropriation={
                  choosesShares ? shares.flatMap((s) => (s.ledgerId ? [{ ledgerId: s.ledgerId, sharePercent: cellAmount(s.sharePercent) }] : [])) : undefined
                }
                onClosed={() => goTo(4, true)}
                onChecklistStale={(message) => {
                  goTo(1, true);
                  setNotice(message);
                }}
              />
            </>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            {step > 1 ? (
              <Button type="button" variant="secondary" onClick={() => goTo(step - 1)}>
                {t('yearEnd:nav.back')}
              </Button>
            ) : null}
            {step < 3 && (canAct || step === 1) ? (
              <Button type="button" disabled={step >= reachable} aria-describedby={nextBlockedText ? 'year-end-next-hint' : undefined} onClick={() => goTo(step + 1)}>
                {t('yearEnd:nav.next')}
              </Button>
            ) : null}
            {canAct && nextBlockedText ? (
              <p id="year-end-next-hint" className="text-sm text-text-muted" role="status">
                {nextBlockedText}
              </p>
            ) : null}
          </div>
        </div>

        <SectionCard title={t('yearEnd:rail.title')} className="lg:sticky lg:top-4">
          <DescriptionList
            className="sm:grid-cols-1"
            items={[
              { label: t('yearEnd:col.year'), value: overview.financialYear.label },
              { label: t('yearEnd:rail.period'), value: `${formatDate(overview.financialYear.startDate)} - ${formatDate(overview.financialYear.endDate)}` },
              { label: t('yearEnd:col.result'), value: result ? <ResultAmount netProfit={result.netProfit} /> : t('yearEnd:rail.hidden') },
              { label: t('yearEnd:rail.toFix'), value: String(blockers) },
              { label: t('yearEnd:rail.toReview'), value: String(unticked) },
              { label: t('yearEnd:rail.lockAfter'), value: formatDate(overview.lock.afterClose) },
            ]}
          />
        </SectionCard>
      </div>
    </div>
  );
}
