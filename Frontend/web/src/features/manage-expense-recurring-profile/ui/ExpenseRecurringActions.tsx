import type { ExpenseRecurringView } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { Pause, Play, PlayCircle, Square } from 'lucide-react';
import { useEffect, useState } from 'react';

import { expensePath, useInvalidateExpenses } from '../../../entities/expense/index.js';
import { changeExpenseRecurring, runExpenseRecurringNow } from '../../../shared/api/expenses.js';
import type { ExpenseRecurringAction } from '../../../shared/api/expenses.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useExpensesTranslation } from '../../../shared/i18n/index.js';
import {
  Alert,
  Button,
  Can,
  Checkbox,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  toast,
} from '../../../shared/ui/index.js';

export interface ExpenseRecurringActionsProps {
  profile: Pick<ExpenseRecurringView, 'id' | 'name' | 'status' | 'version'>;
  /** The profile changed (or the server says it moved on): the page reloads it. */
  onChanged: () => void;
  /** After Run now: the drafts it made, so the page can list them with links. */
  onRan: (generated: Array<{ id: string; date: string }>) => void;
  /** Navigates to a draft (the toast's link). */
  onOpenDraft: (path: string) => void;
}

/**
 * Pause, Resume (with "Also create the drafts I missed"), End (final) and Run now (T-1513 D4). Pause, resume and end need
 * `expenses.edit`; Run now needs `expenses.create`. Run now's toast links to the draft it made. Everything generated is a draft:
 * the copy says so plainly.
 */
export function ExpenseRecurringActions({ profile, onChanged, onRan, onOpenDraft }: ExpenseRecurringActionsProps) {
  const { t } = useExpensesTranslation();
  const invalidate = useInvalidateExpenses();
  const [resumeOpen, setResumeOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [catchUp, setCatchUp] = useState(false);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const change = useMutation({
    mutationFn: ({ action, withCatchUp }: { action: ExpenseRecurringAction; withCatchUp?: boolean }) => changeExpenseRecurring(profile.id, action, profile.version, withCatchUp),
  });
  const canCreate = usePermission('expenses.create');
  const runNow = useMutation({ mutationFn: () => runExpenseRecurringNow(profile.id) });

  useEffect(() => {
    if (resumeOpen) {
      setCatchUp(false);
      setResumeError(null);
    }
  }, [resumeOpen]);

  async function apply(action: ExpenseRecurringAction, withCatchUp?: boolean): Promise<boolean> {
    try {
      await change.mutateAsync({ action, ...(withCatchUp ? { withCatchUp } : {}) });
      toast({ tone: 'success', title: t(`expenses:recurring.toast.${action}`) });
      return true;
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
      return false;
    } finally {
      void invalidate();
      onChanged();
    }
  }

  async function run() {
    try {
      const result = await runNow.mutateAsync();
      const [first] = result.generated;
      if (first) {
        toast({
          tone: 'success',
          title: t('expenses:recurring.toast.ran', { count: result.generated.length }),
          action: { label: t('expenses:recurring.toast.openDraft'), onClick: () => onOpenDraft(expensePath(first.id)) },
        });
      } else {
        toast({ tone: 'info', title: t('expenses:recurring.toast.ranNone') });
      }
      onRan(result.generated);
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    } finally {
      void invalidate();
      onChanged();
    }
  }

  const active = profile.status === 'active';
  const paused = profile.status === 'paused';

  return (
    <>
      {active ? (
        <Can permission="expenses.create">
          <Button type="button" loading={runNow.isPending} onClick={() => void run()}>
            <PlayCircle aria-hidden="true" className="h-4 w-4" />
            {t('expenses:recurring.actions.runNow')}
          </Button>
        </Can>
      ) : null}
      <Can permission="expenses.edit">
        {active ? (
          <Button type="button" variant="outline" loading={change.isPending} onClick={() => void apply('pause')}>
            <Pause aria-hidden="true" className="h-4 w-4" />
            {t('expenses:recurring.actions.pause')}
          </Button>
        ) : null}
        {paused ? (
          <Button type="button" variant="outline" onClick={() => setResumeOpen(true)}>
            <Play aria-hidden="true" className="h-4 w-4" />
            {t('expenses:recurring.actions.resume')}
          </Button>
        ) : null}
        {active || paused ? (
          <Button type="button" variant="outline" onClick={() => setEndOpen(true)}>
            <Square aria-hidden="true" className="h-4 w-4" />
            {t('expenses:recurring.actions.end')}
          </Button>
        ) : null}
        <Dialog open={resumeOpen} onOpenChange={(next) => !change.isPending && setResumeOpen(next)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t('expenses:recurring.resume.title')}</DialogTitle>
              <DialogDescription>{t('expenses:recurring.resume.body')}</DialogDescription>
            </DialogHeader>
            <Checkbox checked={catchUp} onChange={(e) => setCatchUp(e.target.checked)} label={t('expenses:recurring.resume.catchUp')} hint={t('expenses:recurring.resume.catchUpHint')} />
            {resumeError ? <Alert tone="danger" title={resumeError} /> : null}
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setResumeOpen(false)} disabled={change.isPending}>
                {t('common:actions.cancel')}
              </Button>
              <Button
                type="button"
                loading={change.isPending}
                onClick={() =>
                  void (async () => {
                    setResumeError(null);
                    try {
                      await change.mutateAsync({ action: 'resume', ...(catchUp ? { withCatchUp: true } : {}) });
                      setResumeOpen(false);
                      if (catchUp && canCreate) {
                        // Resume only moves the next run date back; the missed drafts exist only once Run now has made them.
                        try {
                          const result = await runNow.mutateAsync();
                          const [first] = result.generated;
                          if (first) {
                            toast({
                              tone: 'success',
                              title: t('expenses:recurring.toast.resumeCatchUpRan', { count: result.generated.length }),
                              action: { label: t('expenses:recurring.toast.openDraft'), onClick: () => onOpenDraft(expensePath(first.id)) },
                            });
                          } else {
                            toast({ tone: 'info', title: t('expenses:recurring.toast.resumeNoneMissed') });
                          }
                          onRan(result.generated);
                        } catch (runError) {
                          toast({ tone: 'danger', title: translateApiError(runError) });
                        }
                      } else {
                        toast({ tone: 'success', title: t(catchUp ? 'expenses:recurring.toast.resumeCatchUp' : 'expenses:recurring.toast.resume') });
                      }
                    } catch (error) {
                      setResumeError(translateApiError(error));
                    } finally {
                      void invalidate();
                      onChanged();
                    }
                  })()
                }
              >
                {t('expenses:recurring.resume.confirm')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <ConfirmDialog
          open={endOpen}
          onOpenChange={setEndOpen}
          tone="danger"
          title={t('expenses:recurring.end.title')}
          description={t('expenses:recurring.end.body', { name: profile.name })}
          confirmLabel={t('expenses:recurring.end.confirm')}
          onConfirm={async () => {
            if (!(await apply('end'))) throw new Error('end failed');
          }}
        />
      </Can>
    </>
  );
}
