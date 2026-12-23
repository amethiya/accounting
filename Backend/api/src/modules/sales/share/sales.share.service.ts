import {
  INVOICE_SHARE_EMAIL_HOURLY_LIMIT,
  INVOICE_SHARE_TTL_DAYS,
  whatsappNumberOf,
  type EmailInvoiceShareBody,
  type InvoiceShareChannel,
  type InvoiceShareLink,
  type InvoiceShareQueued,
  type InvoiceShareView,
  type RevokeInvoiceSharesResponse,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import { z } from 'zod';

import * as repo from './sales.share.repository.js';
import { afterCommit } from '../../../common/after-commit.js';
import { AUDIT_ACTIONS } from '../../../common/audit-contract.js';
import type { TenancyContext } from '../../../common/context.js';
import { AppError } from '../../../common/errors.js';
import { env } from '../../../config/env.js';
import { translatorFor } from '../../../i18n/index.js';
import { mailQueue, type SalesShareMailJobData } from '../../../jobs/queues.js';
import { formatDate, formatRupees } from '../../../lib/format.js';
import { escapeHtml } from '../../../lib/html.js';
import { generateShareToken, hashToken } from '../../../lib/tokens.js';
import { recordOn } from '../../audit/audit.service.js';
import { brandedAppUrl } from '../../branding/branding.app-url.js';
import { wrapEmail } from '../../branding/branding.email-layout.js';
import * as brandingService from '../../branding/branding.service.js';
import * as mastersService from '../../masters/masters.service.js';
import * as settingsService from '../../settings/settings.service.js';
import * as profileService from '../../tenancy/tenancy.profile.service.js';
import { requireKey } from '../sales.documents.controller.js';
import * as documents from '../sales.documents.repository.js';
import { amountDueOf } from '../sales.scan-to-pay.js';
import type { SalesCtx } from '../sales.types.js';

/**
 * M23: sharing an invoice. Every link is new, unguessable and expires; its token is returned once and only its SHA-256 is
 * stored, so a link can be switched off but never read back. Nothing is sent without the user's click: WhatsApp opens in
 * the user's own app with the text filled in, and an email goes through the mail queue. Links, recipients and messages are
 * never logged or audited.
 */

export const isShareable = (h: { docType: string; status: string; number: string | null }): boolean =>
  h.docType === 'sales_invoice' && h.number !== null && (h.status === 'posted' || h.status === 'draft');

async function loadShareable(ctx: SalesCtx, id: string): Promise<documents.HeaderRow> {
  // The link shows the whole invoice, so whoever makes it must be allowed to see it.
  requireKey(ctx, 'sales.view');
  const header = await documents.findHeader(ctx.client, ctx.companyId, id);
  if (!header || header.docType !== 'sales_invoice') throw new AppError('SALES_DOCUMENT_NOT_FOUND');
  if (!isShareable(header)) throw new AppError('SALES_SHARE_NOT_SHAREABLE');
  return header;
}

export async function view(ctx: SalesCtx, tenancy: TenancyContext, id: string): Promise<InvoiceShareView> {
  const header = await loadShareable(ctx, id);
  const party = await mastersService.getParty(ctx.client, ctx.companyId, header.customerId);
  const profile = await profileService.getProfile(ctx.client, tenancy, ctx.companyId);
  const { t, locale } = translatorFor(await settingsService.getDefaultLocale(ctx.client, ctx.companyId));
  const amountDue = await amountDueOf(ctx, { id: header.id, docType: header.docType, status: header.status, number: header.number, totals: { grandTotal: header.grandTotal } });
  const summary = await repo.summaryOf(ctx.client, ctx.companyId, id);
  const vars = {
    companyName: profile.name,
    partyName: header.customerName,
    number: header.number,
    date: formatDate(header.date),
    amount: formatRupees(header.grandTotal),
    amountDue: formatRupees(amountDue),
  };
  return {
    activeLinks: summary.activeLinks,
    lastViewedAt: summary.lastViewedAt?.toISOString() ?? null,
    whatsappNumber: whatsappNumberOf(party.phone),
    email: z.string().email().safeParse(party.email).success ? party.email : null,
    suggested: {
      locale,
      subject: t('invoiceShare.subject', vars),
      message: t(new Decimal(amountDue).gt(0) ? 'invoiceShare.messageDue' : 'invoiceShare.message', vars),
    },
  };
}

async function createLink(ctx: SalesCtx, id: string, channel: InvoiceShareChannel, recipientCount?: number): Promise<InvoiceShareLink & { brand: brandingService.DocumentBrand }> {
  const token = generateShareToken();
  const row = await repo.insert(ctx.client, {
    companyId: ctx.companyId,
    documentId: id,
    channel,
    tokenHash: hashToken(token),
    ttlDays: INVOICE_SHARE_TTL_DAYS,
    createdBy: ctx.actor.userId,
  });
  await audit(ctx, AUDIT_ACTIONS.SALES_DOCUMENT_SHARED, id, { channel, ...(recipientCount !== undefined ? { recipientCount } : {}) });
  const brand = await brandingService.getDocumentBrand(ctx.client, ctx.companyId);
  // The token sits in the fragment, so no server log or Referer header ever holds it (as the invitation link).
  const url = `${brandedAppUrl(env.WEB_APP_URL.replace(/\/+$/, ''), brand.partnerSlug)}/shared/invoice#token=${token}`;
  return { id: row.id, url, expiresAt: row.expiresAt.toISOString(), brand };
}

export async function create(ctx: SalesCtx, id: string, channel: 'link' | 'whatsapp'): Promise<InvoiceShareLink> {
  await loadShareable(ctx, id);
  const { brand: _brand, ...link } = await createLink(ctx, id, channel);
  return link;
}

export async function email(ctx: SalesCtx, tenancy: TenancyContext, id: string, body: EmailInvoiceShareBody): Promise<InvoiceShareQueued> {
  await loadShareable(ctx, id);
  const usage = await repo.emailUsage(ctx.client, ctx.companyId);
  if (usage.count >= INVOICE_SHARE_EMAIL_HOURLY_LIMIT) {
    const waitMs = usage.oldest ? usage.oldest.getTime() + 3_600_000 - Date.now() : 3_600_000;
    throw new AppError('REQUEST_RATE_LIMITED', { retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) });
  }

  const link = await createLink(ctx, id, 'email', body.to.length);
  const profile = await profileService.getProfile(ctx.client, tenancy, ctx.companyId);
  const { t, locale } = translatorFor(await settingsService.getDefaultLocale(ctx.client, ctx.companyId));
  const open = t('invoiceShare.open');
  const typed = body.message.split(/\r\n|\r|\n/).map(escapeHtml).join('<br>\n');
  const wrapped = wrapEmail({
    brand: link.brand,
    bodyHtml: `<p>${typed}</p>\n<p><a href="${escapeHtml(link.url)}">${escapeHtml(open)}</a></p>`,
    bodyText: `${body.message}\n\n${open}: ${link.url}\n`,
    locale,
    showLogo: false,
  });
  const job: SalesShareMailJobData = {
    kind: 'sales_share',
    companyId: ctx.companyId,
    shareId: link.id,
    message: {
      to: body.to.join(', '),
      subject: body.subject,
      text: wrapped.text,
      html: wrapped.html,
      fromName: profile.name,
      ...(profile.email ? { replyTo: profile.email } : {}),
    },
  };
  afterCommit(ctx.client, async () => {
    await mailQueue.add('sales_share', job, { jobId: `sales-share-${link.id}` });
  });
  return { id: link.id, expiresAt: link.expiresAt };
}

/** Switches off every working link of an invoice. Allowed in any state: a cancelled invoice may still have links out. */
export async function revoke(ctx: SalesCtx, id: string): Promise<RevokeInvoiceSharesResponse> {
  requireKey(ctx, 'sales.view');
  const header = await documents.findHeader(ctx.client, ctx.companyId, id);
  if (!header || header.docType !== 'sales_invoice') throw new AppError('SALES_DOCUMENT_NOT_FOUND');
  const revoked = await repo.revokeAll(ctx.client, ctx.companyId, id, ctx.actor.userId);
  if (revoked > 0) await audit(ctx, AUDIT_ACTIONS.SALES_DOCUMENT_SHARE_REVOKED, id, { links: revoked });
  return { revoked };
}

async function audit(ctx: SalesCtx, action: string, documentId: string, summary: Record<string, unknown>): Promise<void> {
  await recordOn(
    ctx.client,
    { action, scopeType: 'company', scopeId: ctx.companyId, companyId: ctx.companyId, entityType: 'sales_document', entityId: documentId, summary },
    ctx.actor,
  );
}
