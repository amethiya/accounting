import type { MonthItemView, MonthPaperKind, MonthView, PortalMonthsView, PortalUploadKind } from '@books/shared';
import { Check, RotateCcw, Upload } from 'lucide-react';
import { useState } from 'react';

import { MonthItemChip, MonthStateChip, PaperKindIcon, useMarkMonth } from '../../entities/customer-paper/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatMonth } from '../../shared/lib/dates.js';
import { Button, ReasonDialog, SectionCard, toast } from '../../shared/ui/index.js';

export interface MonthCardProps {
  companyId: string;
  month: MonthView;
  can: PortalMonthsView['can'];
  /** Left out where papers cannot be sent from. */
  onSend?: ((kind: PortalUploadKind, period: string) => void) | undefined;
}

/** What each button says about the papers of one kind. */
const SAYS = { allSent: 'all', allReceived: 'all', nothing: 'none', undo: 'open' } as const;
const SAY = { allSent: 'allSent', allReceived: 'allReceived', nothing: 'nothing', undo: 'undo' } as const;

/**
 * One month of the paper list: what is asked for, what is in, and the one or two things to do about each kind. The
 * customer sends papers and says when a kind is complete; the accountant can do so too, and can say something is missing.
 */
export function MonthCard({ companyId, month, can, onSend }: MonthCardProps) {
  const { t, i18n } = useAppTranslation(['portal', 'common']);
  const mark = useMarkMonth(companyId);
  const [missing, setMissing] = useState<MonthPaperKind | null>(null);
  const name = formatMonth(month.period, i18n.language);

  async function say(kind: MonthPaperKind, state: 'all' | 'none' | 'open') {
    try {
      await mark.mutateAsync({ state, period: month.period, kind });
    } catch (e) {
      toast({ tone: 'danger', title: translateApiError(e) });
    }
  }

  function actions({ kind, state, papers }: MonthItemView) {
    const label = (key: 'send' | 'sendMore' | 'allSent' | 'allReceived' | 'nothing' | 'undo' | 'missing') => ({ children: t(`portal:months.action.${key}`), 'aria-label': t('portal:months.actionFor', { action: t(`portal:months.action.${key}`), kind: t(`portal:kind.${kind}`), month: name }) });
    const step = (key: keyof typeof SAYS) => {
      const to = SAYS[key];
      const { children, ...rest } = label(key);
      return (
        <Button key={key} type="button" size="sm" variant={key === 'undo' ? 'ghost' : 'outline'} disabled={mark.isPending} onClick={() => void say(kind, to)} {...rest}>
          {to === 'all' ? <Check aria-hidden="true" className="h-4 w-4" /> : null}
          {children}
        </Button>
      );
    };
    const done = state === 'all' || state === 'none';
    if (can.askAgain) {
      const { children, ...rest } = label('missing');
      return (
        <>
          {done ? null : step(SAY.allReceived)}
          {state === 'missing' ? step(SAY.nothing) : null}
          {state === 'again' ? null : (
            <Button type="button" size="sm" variant="ghost" onClick={() => setMissing(kind)} {...rest}>
              <RotateCcw aria-hidden="true" className="h-4 w-4" />
              {children}
            </Button>
          )}
        </>
      );
    }
    if (done) return can.mark ? step(SAY.undo) : null;
    const { children, ...rest } = label(papers > 0 && state !== 'again' ? 'sendMore' : 'send');
    return (
      <>
        {onSend ? (
          <Button type="button" size="sm" variant={papers > 0 && state !== 'again' ? 'outline' : 'primary'} onClick={() => onSend(kind, month.period)} {...rest}>
            <Upload aria-hidden="true" className="h-4 w-4" />
            {children}
          </Button>
        ) : null}
        {!can.mark ? null : papers > 0 ? step(SAY.allSent) : step(SAY.nothing)}
      </>
    );
  }

  return (
    <SectionCard
      title={name}
      description={t(month.state === 'complete' ? 'portal:months.complete' : month.state === 'late' ? 'portal:months.wasDue' : 'portal:months.dueOn', { date: formatDate(month.dueOn) })}
      actions={<MonthStateChip state={month.state} />}
      className={month.state === 'late' ? 'border-danger' : undefined}
      bodyClassName="p-0"
    >
      <ul className="divide-y divide-border">
        {month.items.map((item) => (
          <li key={item.kind} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <PaperKindIcon kind={item.kind} className="mt-0.5 h-5 w-5 shrink-0 text-text-muted" />
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium text-text">
                  {t(`portal:kind.${item.kind}`)}
                  <MonthItemChip item={item} />
                </p>
                {item.note ? <p className="mt-0.5 break-words text-sm text-text">{item.note}</p> : null}
                {item.state === 'all' && item.papers > 0 ? <p className="mt-0.5 text-xs text-text-muted">{t('portal:months.itemSent', { count: item.papers })}</p> : null}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 sm:justify-end">{actions(item)}</div>
          </li>
        ))}
      </ul>
      <ReasonDialog
        open={missing !== null}
        onOpenChange={(open) => !open && setMissing(null)}
        title={t('portal:months.missing.title', { kind: missing ? t(`portal:kind.${missing}`) : '', month: name })}
        description={t('portal:months.missing.description')}
        reasonLabel={t('portal:months.missing.label')}
        confirmLabel={t('portal:months.missing.submit')}
        cancelLabel={t('common:actions.cancel')}
        minLength={3}
        onSubmit={async (note) => {
          await mark.mutateAsync({ state: 'again', period: month.period, kind: missing!, note });
          setMissing(null);
          toast({ tone: 'success', title: t('portal:months.missing.done') });
        }}
      />
    </SectionCard>
  );
}
