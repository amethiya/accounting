import { emailInvoiceShareBody, INVOICE_SHARE_MAX_RECIPIENTS, INVOICE_SHARE_MESSAGE_MAX, INVOICE_SHARE_SUBJECT_MAX, INVOICE_SHARE_TTL_DAYS, whatsappNumberOf, whatsappUrl } from '@books/shared';
import type { InvoiceShareView } from '@books/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Mail, MessageCircle, Share2 } from 'lucide-react';
import { useState } from 'react';

import { createInvoiceShare, emailInvoiceShare, fetchInvoiceShare, revokeInvoiceShares, salesShareKeys } from '../../../shared/api/salesShare.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { translateApiError, useSalesTranslation } from '../../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../../shared/lib/dates.js';
import {
  Alert,
  Button,
  Can,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  Skeleton,
  Textarea,
  toast,
} from '../../../shared/ui/index.js';

export interface ShareSalesDocumentProps {
  doc: { id: string; number: string | null; status: string };
}

/**
 * "Share" on an invoice (M23, `sales.share`): WhatsApp with the text filled in, a copied link, or an email. Offered once the
 * invoice has a number and while it is not cancelled. Nothing goes out without the user's own click, and WhatsApp itself is
 * always sent by the user, from their own WhatsApp.
 */
export function ShareSalesDocument({ doc }: ShareSalesDocumentProps) {
  const { t } = useSalesTranslation();
  const [open, setOpen] = useState(false);
  if (doc.number === null || (doc.status !== 'posted' && doc.status !== 'draft')) return null;
  return (
    <Can permission="sales.share">
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        <Share2 aria-hidden="true" className="h-4 w-4" />
        {t('sales:share.button')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="grid-cols-[minmax(0,1fr)] max-h-[100dvh] max-w-xl overflow-y-auto max-sm:h-[100dvh] max-sm:w-screen max-sm:max-w-none max-sm:rounded-none">
          <DialogHeader>
            <DialogTitle>{t('sales:share.title', { number: doc.number })}</DialogTitle>
            <DialogDescription>{t('sales:share.description', { days: INVOICE_SHARE_TTL_DAYS })}</DialogDescription>
          </DialogHeader>
          {open ? <ShareBody invoiceId={doc.id} /> : null}
        </DialogContent>
      </Dialog>
    </Can>
  );
}

function ShareBody({ invoiceId }: { invoiceId: string }) {
  const companyKey = useCompanyKey();
  const view = useQuery({
    queryKey: salesShareKeys.view(companyKey, invoiceId),
    queryFn: ({ signal }) => fetchInvoiceShare(invoiceId, signal),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  if (view.data) return <ShareForm invoiceId={invoiceId} view={view.data} />;
  if (view.error) return <Alert tone="danger" title={translateApiError(view.error)} />;
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
  );
}

type Busy = 'whatsapp' | 'link' | 'email' | 'revoke';

/** Seeded from the first answer; a refetch only refreshes the count of working links, never what was typed. */
function ShareForm({ invoiceId, view }: { invoiceId: string; view: InvoiceShareView }) {
  const { t } = useSalesTranslation();
  const companyKey = useCompanyKey();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState(view.suggested.message);
  const [phone, setPhone] = useState(view.whatsappNumber ? `+${view.whatsappNumber}` : '');
  const [emailOpen, setEmailOpen] = useState(false);
  const [to, setTo] = useState(view.email ?? '');
  const [subject, setSubject] = useState(view.suggested.subject);
  const [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [showProblems, setShowProblems] = useState(false);
  const [confirmingRevoke, setConfirmingRevoke] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const number = whatsappNumberOf(phone);
  const phoneInvalid = phone.trim() !== '' && number === null;
  const messageMissing = message.trim() === '';
  const recipients = to.split(/[\s,;]+/).filter(Boolean);
  const mail = emailInvoiceShareBody.safeParse({ to: recipients, subject, message });
  const toInvalid = !mail.success && mail.error.issues.some((issue) => issue.path[0] === 'to');

  async function run(kind: Busy, action: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(translateApiError(e));
    } finally {
      setBusy(null);
      void queryClient.invalidateQueries({ queryKey: salesShareKeys.view(companyKey, invoiceId) });
    }
  }

  async function openWhatsApp() {
    if (phoneInvalid) return;
    // Opened at once, from the click, so a pop-up blocker allows it; pointed at WhatsApp when the link arrives.
    const tab = window.open('', '_blank');
    if (!tab) {
      setError(t('sales:share.popupBlocked'));
      return;
    }
    tab.opener = null;
    await run('whatsapp', async () => {
      try {
        const created = await createInvoiceShare(invoiceId, 'whatsapp');
        tab.location.href = whatsappUrl(number, [message.trim(), created.url].filter(Boolean).join('\n\n'));
      } catch (e) {
        tab.close();
        throw e;
      }
    });
  }

  async function copyLink() {
    await run('link', async () => {
      const current = link ?? (await createInvoiceShare(invoiceId, 'link'));
      setLink(current);
      try {
        await navigator.clipboard.writeText(current.url);
        toast({ tone: 'success', title: t('sales:share.link.copied') });
      } catch {
        // Some browsers refuse the clipboard after a wait: the link is on screen to copy by hand.
        toast({ tone: 'info', title: t('sales:share.link.copyByHand') });
      }
    });
  }

  async function sendEmail() {
    setShowProblems(true);
    if (!mail.success) return;
    await run('email', async () => {
      await emailInvoiceShare(invoiceId, mail.data);
      toast({ tone: 'success', title: t('sales:share.email.queued') });
      setEmailOpen(false);
      setShowProblems(false);
    });
  }

  async function turnOff() {
    await run('revoke', async () => {
      await revokeInvoiceShares(invoiceId);
      setLink(null);
      setConfirmingRevoke(false);
      toast({ tone: 'success', title: t('sales:share.revoke.done') });
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <FormField
        label={t('sales:share.message.label')}
        hint={t('sales:share.message.hint')}
        {...(showProblems && messageMissing ? { error: t('sales:share.message.required') } : {})}
      >
        <Textarea rows={5} value={message} maxLength={INVOICE_SHARE_MESSAGE_MAX} onChange={(e) => setMessage(e.target.value)} />
      </FormField>

      <FormField
        label={t('sales:share.whatsapp.label')}
        hint={t('sales:share.whatsapp.hint')}
        {...(phoneInvalid ? { error: t('sales:share.whatsapp.invalid') } : {})}
      >
        <Input type="tel" inputMode="tel" value={phone} placeholder={t('sales:share.whatsapp.placeholder')} onChange={(e) => setPhone(e.target.value)} />
      </FormField>

      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy !== null || phoneInvalid} onClick={() => void openWhatsApp()}>
          <MessageCircle aria-hidden="true" className="h-4 w-4" />
          {t('sales:share.whatsapp.open')}
        </Button>
        <Button type="button" variant="secondary" disabled={busy !== null} onClick={() => void copyLink()}>
          <Copy aria-hidden="true" className="h-4 w-4" />
          {t('sales:share.link.copy')}
        </Button>
        <Button type="button" variant="secondary" aria-expanded={emailOpen} disabled={busy !== null} onClick={() => setEmailOpen(!emailOpen)}>
          <Mail aria-hidden="true" className="h-4 w-4" />
          {t('sales:share.email.toggle')}
        </Button>
      </div>

      {link ? (
        <FormField label={t('sales:share.link.label')} hint={t('sales:share.link.hint', { date: formatDate(link.expiresAt) })}>
          <Input readOnly value={link.url} onFocus={(e) => e.target.select()} />
        </FormField>
      ) : null}

      {emailOpen ? (
        <section aria-label={t('sales:share.email.toggle')} className="flex flex-col gap-4 rounded-lg border border-border p-4">
          <FormField
            label={t('sales:share.email.to')}
            required
            hint={t('sales:share.email.toHint', { max: INVOICE_SHARE_MAX_RECIPIENTS })}
            {...(showProblems && toInvalid ? { error: t('sales:share.email.toInvalid', { max: INVOICE_SHARE_MAX_RECIPIENTS }) } : {})}
          >
            <Input inputMode="email" autoComplete="off" value={to} onChange={(e) => setTo(e.target.value)} />
          </FormField>
          <FormField label={t('sales:share.email.subject')} required {...(showProblems && subject.trim() === '' ? { error: t('sales:share.email.subjectRequired') } : {})}>
            <Input value={subject} maxLength={INVOICE_SHARE_SUBJECT_MAX} onChange={(e) => setSubject(e.target.value)} />
          </FormField>
          <Button type="button" className="self-start" disabled={busy !== null} onClick={() => void sendEmail()}>
            {busy === 'email' ? t('sales:share.email.sending') : t('sales:share.email.send')}
          </Button>
        </section>
      ) : null}

      {error ? <Alert tone="danger" title={error} /> : null}

      {view.activeLinks > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-sm text-text-muted">
          <p>
            {t('sales:share.active', { count: view.activeLinks })}{' '}
            {view.lastViewedAt ? t('sales:share.lastViewed', { when: formatDateTime(view.lastViewedAt) }) : t('sales:share.neverViewed')}
          </p>
          {confirmingRevoke ? (
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-text">{t('sales:share.revoke.confirm')}</span>
              <Button type="button" size="sm" variant="danger" disabled={busy !== null} onClick={() => void turnOff()}>
                {t('sales:share.revoke.yes')}
              </Button>
              <Button type="button" size="sm" variant="secondary" disabled={busy !== null} onClick={() => setConfirmingRevoke(false)}>
                {t('sales:share.revoke.no')}
              </Button>
            </span>
          ) : (
            <Button type="button" size="sm" variant="secondary" disabled={busy !== null} onClick={() => setConfirmingRevoke(true)}>
              {t('sales:share.revoke.button')}
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}
