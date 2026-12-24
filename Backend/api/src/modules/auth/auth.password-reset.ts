import { completePasswordReset, findUserForReset } from './auth.service.js';
import { AppError } from '../../common/errors.js';
import { pool } from '../../db/client.js';
import { translatorFor } from '../../i18n/index.js';
import { mailQueue, type MailJobMessage } from '../../jobs/queues.js';
import { countPasswordResets, savePasswordReset, takePasswordReset } from '../../lib/session-events.js';
import { generateInvitationToken } from '../../lib/tokens.js';
import { appUrlOf } from '../branding/branding.app-url.js';
import { wrapEmail } from '../branding/branding.email-layout.js';
import * as brandingService from '../branding/branding.service.js';
import type { DocumentBrand } from '../branding/branding.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import { setSessionVars } from '../tenancy/tenancy.session.js';

/**
 * "Forgot password": a link by email that sets a new password once.
 *
 * Asking for a link gives the same answer, in the same time, for every email: the lookup happens later, in the mail
 * worker, so nobody can use it to find out who has an account. Only a hash of the token is kept, in Redis, and it is
 * gone after the first use or after `RESET_LINK_MINUTES`. The token itself is never queued, logged or audited.
 */
const RESET_LINK_MINUTES = 60;
/** Emails to one address in an hour; more are quietly not sent. */
const RESETS_PER_HOUR = 5;

export interface ResetMeta {
  userAgent: string | null;
  ipAddress: string | null;
  requestId: string;
}

export async function requestPasswordReset(email: string): Promise<void> {
  await mailQueue.add('password_reset', { kind: 'password_reset', email });
}

/** Mail worker: makes the link and sends it, when the email belongs to an account that signs in with a password. */
export async function sendPasswordReset(email: string, send: (message: MailJobMessage) => Promise<unknown>): Promise<void> {
  const user = await findUserForReset(email);
  if (!user) return;
  if ((await countPasswordResets(user.id, 3600)) > RESETS_PER_HOUR) return;
  const token = generateInvitationToken();
  await savePasswordReset(user.id, token, RESET_LINK_MINUTES * 60);
  await send(renderPasswordResetEmail({ to: user.email, fullName: user.fullName, locale: user.locale, token, brand: await brandForUser(user.id) }));
}

export async function resetPassword(token: string, newPassword: string, meta: ResetMeta): Promise<void> {
  const userId = await takePasswordReset(token);
  if (!userId) throw new AppError('AUTH_RESET_LINK_INVALID');
  try {
    await completePasswordReset(userId, newPassword, meta);
  } catch (error) {
    // Only the new password was wrong: the link must still work for the next try.
    if (error instanceof AppError && error.reason === 'AUTH_PASSWORD_IS_LOGIN') await savePasswordReset(userId, token, RESET_LINK_MINUTES * 60);
    throw error;
  }
}

/** The brand of the one place this person works in; the platform's when they work in several. */
async function brandForUser(userId: string): Promise<DocumentBrand> {
  const assignments = await rbacService.listMyAssignments(userId);
  const only = assignments.length === 1 ? assignments[0] : undefined;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await setSessionVars(client, { userId: null, scopeType: 'platform', companyId: null, partnerId: null, caFirmId: null });
    const brand = await brandingService.getScopeBrand(client, only?.scopeType ?? 'platform', only?.scopeId ?? null);
    await client.query('COMMIT');
    return brand;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

interface PasswordResetMailInput {
  to: string;
  fullName: string;
  locale: string | null;
  token: string;
  brand: DocumentBrand;
}

/** The link keeps the token in the URL fragment, as an invitation does, so it never reaches a server log. */
function renderPasswordResetEmail(input: PasswordResetMailInput): MailJobMessage {
  const { t, locale } = translatorFor(input.locale);
  const link = `${appUrlOf(input.brand)}/reset-password#token=${encodeURIComponent(input.token)}`;
  const minutes = RESET_LINK_MINUTES;
  const bodyText = [
    t('passwordReset.greeting', { fullName: input.fullName }),
    '',
    t('passwordReset.body'),
    link,
    '',
    t('passwordReset.expiry', { minutes }),
    '',
    t('passwordReset.ignore'),
    '',
  ].join('\n');
  const bodyHtml = [
    `<p>${t('passwordReset.greeting', { fullName: escapeHtml(input.fullName) })}</p>`,
    `<p>${t('passwordReset.body')}<br><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>`,
    `<p>${t('passwordReset.expiry', { minutes })}</p>`,
    `<p>${t('passwordReset.ignore')}</p>`,
  ].join('\n');
  const wrapped = wrapEmail({ brand: input.brand, bodyHtml, bodyText, locale, showLogo: true });
  return { to: input.to, subject: t('passwordReset.subject'), text: wrapped.text, html: wrapped.html, fromName: input.brand.emailSenderName ?? input.brand.name };
}
