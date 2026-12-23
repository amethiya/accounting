import { loginId as loginIdSchema } from '@books/shared';
import type { BulkCustomerLoginResponse } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { Copy, KeyRound, MessageCircle } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useLoginMessage } from './useLoginMessage.js';
import { useInvalidatePapers } from '../../entities/customer-paper/index.js';
import { ApiError } from '../../shared/api/client.js';
import { createCustomerLogins } from '../../shared/api/customerPortal.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, toast } from '../../shared/ui/index.js';

export interface BulkCustomerLoginsDialogProps {
  firmId: string;
  /** Null keeps it closed. */
  customers: readonly { id: string; name: string }[] | null;
  onClose: () => void;
}
interface Row {
  companyId: string;
  company: string;
  fullName: string;
  loginId: string;
}

/** Logins for many customers in one go. A row left without a mobile number or email is skipped; one the server refuses says why and the rest are kept. */
export function BulkCustomerLoginsDialog({ firmId, customers, onClose }: BulkCustomerLoginsDialogProps) {
  const { t } = useAppTranslation(['portal', 'common']);
  const { messageOf, whatsappOf } = useLoginMessage();
  const invalidate = useInvalidatePapers();
  const [rows, setRows] = useState<Row[]>([]);
  const [tried, setTried] = useState(false);
  const [results, setResults] = useState<BulkCustomerLoginResponse['results'] | null>(null);
  const create = useMutation({ mutationFn: (logins: { companyId: string; fullName: string; loginId: string }[]) => createCustomerLogins(firmId, { logins }) });
  const { reset } = create;
  const open = customers !== null;
  useEffect(() => {
    if (!customers) return;
    setRows(customers.map((c) => ({ companyId: c.id, company: c.name, fullName: c.name, loginId: '' })));
    setTried(false);
    setResults(null);
    reset();
    // Only when it opens: what was typed stays while the list behind it refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, reset]);

  const filled = rows.filter((r) => r.loginId.trim() !== '');
  const wrong = (r: Row) => r.loginId.trim() !== '' && !loginIdSchema.safeParse(r.loginId).success;
  const patch = (companyId: string, change: Partial<Row>) => setRows((all) => all.map((r) => (r.companyId === companyId ? { ...r, ...change } : r)));

  async function submit() {
    setTried(true);
    if (filled.length === 0 || filled.some((r) => wrong(r) || r.fullName.trim() === '')) return;
    try {
      const answer = await create.mutateAsync(filled.map((r) => ({ companyId: r.companyId, fullName: r.fullName.trim(), loginId: r.loginId.trim() })));
      setResults(answer.results);
      void invalidate();
    } catch {
      // Shown in the dialog.
    }
  }

  const made = (results ?? []).filter((r) => r.failed === null).map((r) => ({ companyId: r.companyId, fullName: rows.find((x) => x.companyId === r.companyId)?.fullName ?? '', loginId: r.loginId, password: r.password }));
  async function copyAll() {
    try {
      await navigator.clipboard.writeText(made.map(messageOf).join('\n\n----------\n\n'));
      toast({ tone: 'success', title: t('portal:logins.copied') });
    } catch {
      toast({ tone: 'warning', title: t('portal:logins.copyFailed') });
    }
  }
  const nameOf = (companyId: string) => rows.find((r) => r.companyId === companyId)?.company ?? '';

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !create.isPending && onClose()}>
      <DialogContent className="max-h-[100dvh] max-w-4xl grid-cols-[minmax(0,1fr)] overflow-y-auto max-sm:h-[100dvh] max-sm:w-screen max-sm:max-w-none max-sm:rounded-none">
        <DialogHeader>
          <DialogTitle>{t('portal:logins.bulkTitle')}</DialogTitle>
          <DialogDescription>{t(results ? 'portal:logins.bulkResult' : 'portal:logins.bulkDescription')}</DialogDescription>
        </DialogHeader>
        {results ? (
          <div className="flex flex-col gap-4">
            {made.some((m) => m.password !== null) ? <Alert tone="warning" title={t('portal:logins.shownOnce')} /> : null}
            <ul aria-label={t('portal:logins.list')} className="flex flex-col divide-y divide-border rounded-md border border-border">
              {results.map((r) => {
                const login = made.find((m) => m.companyId === r.companyId);
                return (
                  <li key={r.companyId} className="grid gap-2 p-3 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center">
                    <span className="min-w-0 truncate font-medium text-text" title={nameOf(r.companyId)}>
                      {nameOf(r.companyId)}
                    </span>
                    {login ? (
                      <span className="min-w-0">
                        <span className="block break-all text-text-muted">{r.loginId}</span>
                        <span className="block font-mono font-semibold text-text">{r.password ?? t('portal:logins.keepsPassword')}</span>
                      </span>
                    ) : (
                      <span className="text-danger">{translateApiError(new ApiError(409, 'CONFLICT', '', undefined, { reason: r.failed ?? undefined }))}</span>
                    )}
                    {login ? (
                      <Button asChild size="sm" variant="outline">
                        <a href={whatsappOf(login)} target="_blank" rel="noreferrer" aria-label={t('portal:logins.whatsappTo', { name: nameOf(r.companyId) })}>
                          <MessageCircle aria-hidden="true" className="h-4 w-4" />
                          {t('portal:logins.whatsapp')}
                        </a>
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <ul aria-label={t('portal:logins.list')} className="flex max-h-[50dvh] flex-col divide-y divide-border overflow-y-auto rounded-md border border-border">
              {rows.map((r) => (
                <li key={r.companyId} className="grid gap-2 p-3 sm:grid-cols-3 sm:items-center">
                  <span className="min-w-0 truncate text-sm font-medium text-text" title={r.company}>
                    {r.company}
                  </span>
                  <Input aria-label={t('portal:logins.fullNameOf', { name: r.company })} placeholder={t('portal:logins.fullName')} value={r.fullName} maxLength={120} aria-invalid={tried && r.fullName.trim() === ''} onChange={(e) => patch(r.companyId, { fullName: e.target.value })} />
                  <div>
                    <Input aria-label={t('portal:logins.loginIdOf', { name: r.company })} placeholder={t('portal:logins.loginIdLabel')} value={r.loginId} maxLength={254} autoComplete="off" aria-invalid={tried && wrong(r)} onChange={(e) => patch(r.companyId, { loginId: e.target.value })} />
                    {tried && wrong(r) ? <p className="mt-1 text-xs text-danger">{t('portal:logins.loginIdWrong')}</p> : null}
                  </div>
                </li>
              ))}
            </ul>
            {create.isError ? <Alert tone="danger" title={translateApiError(create.error)} /> : null}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={create.isPending} onClick={onClose}>
            {t(results ? 'common:actions.close' : 'common:actions.cancel')}
          </Button>
          {results ? (
            made.length > 0 ? (
              <Button type="button" onClick={() => void copyAll()}>
                <Copy aria-hidden="true" className="h-4 w-4" />
                {t('portal:logins.copyAll')}
              </Button>
            ) : null
          ) : (
            <Button type="button" loading={create.isPending} disabled={filled.length === 0} onClick={() => void submit()}>
              <KeyRound aria-hidden="true" className="h-4 w-4" />
              {t('portal:logins.bulkCreate', { count: filled.length })}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
