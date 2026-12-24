import type { RecurringProfileView } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { Pause, Play, PlayCircle, Square } from 'lucide-react';
import { useEffect, useState } from 'react';

import { invoicePath, useInvalidateSales } from '../../../entities/sales-document/index.js';
import { changeRecurringProfile, runRecurringNow } from '../../../shared/api/sales.js';
import type { RecurringLifecycleAction } from '../../../shared/api/sales.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useSalesTranslation } from '../../../shared/i18n/index.js';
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
  MoreActions,
  toast,
} from '../../../shared/ui/index.js';

export interface RecurringProfileActionsProps {
  profile: Pick<RecurringProfileView, 'id' | 'name' | 'status' | 'version'>;
  /** The profile changed (or the server says it moved on): the page reloads it. */
  onChanged: () => void;
  /** After Run now: the drafts it made, so the page can list them with links. */
  onRan: (generated: Array<{ id: string; date: string }>) => void;
  /** Navigates to a draft (the toast's link). */
  onOpenDraft: (path: string) => void;
}

/**
 * Pause, Resume (with "Create the missed invoices too"), End (final) and Run now (T-1313 D6). Pause, resume and end need
 * `sales.edit`; Run now needs `sales.create`. Run now's toast links to the draft it made. Everything generated is a draft:
 * the copy says so plainly.
 */
export function RecurringProfileActions({ profile, onChanged, onRan, onOpenDraft }: RecurringProfileActionsProps) {
  const { t } = useSalesTranslation();
  const invalidate = useInvalidateSales();
  const [resumeOpen, setResumeOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [catchUp, setCatchUp] = useState(false);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const change = useMutation({
    mutationFn: ({ action, withCatchUp }: { action: RecurringLifecycleAction; withCatchUp?: boolean }) => changeRecurringProfile(profile.id, action, profile.version, withCatchUp),
  });
  const canCreate = usePermission('sales.create');
  const runNow = useMutation({ mutationFn: () => runRecurringNow(profile.id) });

  useEffect(() => {
    if (resumeOpen) {
      setCatchUp(false);
      setResumeError(null);
    }
  }, [resumeOpen]);

  async function apply(action: RecurringLifecycleAction, withCatchUp?: boolean): Promise<boolean> {
    try {
      await change.mutateAsync({ action, ...(withCatchUp ? { withCatchUp } : {}) });
      toast({ tone: 'success', title: t(`sales:recurring.toast.${action}`) });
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
          title: t('sales:recurring.toast.ran', { count: result.generated.length }),
          action: { label: t('sales:recurring.toast.openDraft'), onClick: () => onOpenDraft(invoicePath(first.id)) },
        });
      } else {
        toast({ tone: 'info', title: t('sales:recurring.toast.ranNone') });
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
      {/* Pause and End are secondary: behind "More", End last in the danger tone. */}
      <MoreActions label={t('sales:actions.more')}>
        <Can permission="sales.edit">
          {active ? (
            <Button type="button" variant="outline" loading={change.isPending} onClick={() => void apply('pause')}>
              <Pause aria-hidden="true" className="h-4 w-4" />
              {t('sales:recurring.actions.pause')}
            </Button>
          ) : null}
          {active || paused ? (
            <div className="contents" data-tone="danger">
              <Button type="button" variant="outline" onClick={() => setEndOpen(true)}>
                <Square aria-hidden="true" className="h-4 w-4" />
                {t('sales:recurring.actions.end')}
              </Button>
            </div>
          ) : null}
        </Can>
      </MoreActions>
      {active ? (
        <Can permission="sales.create">
          <Button type="button" loading={runNow.isPending} onClick={() => void run()}>
            <PlayCircle aria-hidden="true" className="h-4 w-4" />
            {t('sales:recurring.actions.runNow')}
          </Button>
        </Can>
      ) : null}
      <Can permission="sales.edit">
        {paused ? (
          <Button type="button" onClick={() => setResumeOpen(true)}>
            <Play aria-hidden="true" className="h-4 w-4" />
            {t('sales:recurring.actions.resume')}
          </Button>
        ) : null}
      </Can>
      <Can permission="sales.edit">
        <Dialog open={resumeOpen} onOpenChange={(next) => !change.isPending && setResumeOpen(next)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t('sales:recurring.resume.title')}</DialogTitle>
              <DialogDescription>{t('sales:recurring.resume.body')}</DialogDescription>
            </DialogHeader>
            <Checkbox checked={catchUp} onChange={(e) => setCatchUp(e.target.checked)} label={t('sales:recurring.resume.catchUp')} hint={t('sales:recurring.resume.catchUpHint')} />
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
                              title: t('sales:recurring.toast.resumeCatchUpRan', { count: result.generated.length }),
                              action: { label: t('sales:recurring.toast.openDraft'), onClick: () => onOpenDraft(invoicePath(first.id)) },
                            });
                          } else {
                            toast({ tone: 'info', title: t('sales:recurring.toast.resumeNoneMissed') });
                          }
                          onRan(result.generated);
                        } catch (runError) {
                          toast({ tone: 'danger', title: translateApiError(runError) });
                        }
                      } else {
                        toast({ tone: 'success', title: t(catchUp ? 'sales:recurring.toast.resumeCatchUp' : 'sales:recurring.toast.resume') });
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
                {t('sales:recurring.resume.confirm')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <ConfirmDialog
          open={endOpen}
          onOpenChange={setEndOpen}
          tone="danger"
          title={t('sales:recurring.end.title')}
          description={t('sales:recurring.end.body', { name: profile.name })}
          consequences={
            <ul>
              <li>{t('sales:recurring.end.consequence1')}</li>
              <li>{t('sales:recurring.end.consequence2')}</li>
            </ul>
          }
          confirmLabel={t('sales:recurring.end.confirm')}
          onConfirm={async () => {
            if (!(await apply('end'))) throw new Error('end failed');
          }}
        />
      </Can>
    </>
  );
}
