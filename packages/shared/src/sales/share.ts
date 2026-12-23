import { z } from 'zod';

import { UPI_ID_PATTERN } from './upi.js';
import { localeCode } from '../users/index.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * Sharing an invoice (M23): an unguessable, expiring link to one invoice, handed over on WhatsApp (a wa.me link the user
 * sends from their own WhatsApp), by email, or copied. The WhatsApp Business API is out of scope (X6).
 */

/** How long a link works. */
export const INVOICE_SHARE_TTL_DAYS = 90;
export const INVOICE_SHARE_MAX_RECIPIENTS = 5;
export const INVOICE_SHARE_SUBJECT_MAX = 150;
export const INVOICE_SHARE_MESSAGE_MAX = 1000;
/** Invoice emails one company may queue per rolling hour. */
export const INVOICE_SHARE_EMAIL_HOURLY_LIMIT = 50;

export const invoiceShareChannel = z.enum(['link', 'whatsapp', 'email']);
export type InvoiceShareChannel = z.infer<typeof invoiceShareChannel>;

const timestamp = z.string();
const recipient = z.string().trim().toLowerCase().email(VALIDATION_CODES.EMAIL_INVALID).max(254);

/** What the share form starts with. Reading it creates no link. */
export const invoiceShareView = z.object({
  activeLinks: z.number().int(),
  /** The last time a customer opened any link to this invoice. */
  lastViewedAt: timestamp.nullable(),
  /** The customer's number for wa.me (country code first, digits only), or null when Masters holds none that is usable. */
  whatsappNumber: z.string().nullable(),
  email: z.string().nullable(),
  /** In the company's language, without the link: the link is added after the text. */
  suggested: z.object({ locale: localeCode, subject: z.string(), message: z.string() }),
});
export type InvoiceShareView = z.infer<typeof invoiceShareView>;

export const createInvoiceShareBody = z.object({ channel: z.enum(['link', 'whatsapp']) }).strict();
export type CreateInvoiceShareBody = z.infer<typeof createInvoiceShareBody>;

/** The only response that ever carries the link: just its hash is stored. */
export const invoiceShareLink = z.object({ id: z.string().uuid(), url: z.string(), expiresAt: timestamp });
export type InvoiceShareLink = z.infer<typeof invoiceShareLink>;

export const emailInvoiceShareBody = z
  .object({
    to: z
      .array(recipient)
      .min(1)
      .max(INVOICE_SHARE_MAX_RECIPIENTS)
      .transform((list) => [...new Set(list)]),
    subject: z.string().trim().min(1).max(INVOICE_SHARE_SUBJECT_MAX),
    message: z.string().trim().min(1).max(INVOICE_SHARE_MESSAGE_MAX),
  })
  .strict();
export type EmailInvoiceShareBody = z.infer<typeof emailInvoiceShareBody>;

export const invoiceShareQueued = z.object({ id: z.string().uuid(), expiresAt: timestamp });
export type InvoiceShareQueued = z.infer<typeof invoiceShareQueued>;

export const revokeInvoiceSharesResponse = z.object({ revoked: z.number().int() });
export type RevokeInvoiceSharesResponse = z.infer<typeof revokeInvoiceSharesResponse>;

// ---------------------------------------------------------------- public side

/** The token travels in the body (it came from the URL fragment), never in a URL the server sees. */
export const sharedInvoiceBody = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, VALIDATION_CODES.FORMAT_INVALID) }).strict();
export type SharedInvoiceBody = z.infer<typeof sharedInvoiceBody>;

/** What a customer sees: only what is printed on their own invoice, plus what is still due. */
export const sharedInvoice = z.object({
  companyName: z.string(),
  customerName: z.string(),
  number: z.string(),
  date: z.string(),
  dueDate: z.string().nullable(),
  grandTotal: z.string(),
  /** What is still due; `0.00` when paid or cancelled. */
  amountDue: z.string(),
  status: z.enum(['due', 'paid', 'cancelled']),
  upi: z
    .object({
      upiId: z.string().regex(UPI_ID_PATTERN),
      uri: z.string(),
      /** A `data:` URI of the QR image. */
      qr: z.string(),
    })
    .nullable(),
  expiresAt: timestamp,
});
export type SharedInvoice = z.infer<typeof sharedInvoice>;

// ---------------------------------------------------------------- WhatsApp

/**
 * A phone number as wa.me takes it: country code first, digits only. A bare 10-digit Indian mobile number gets 91; a number
 * with another country code must be written with `+` or `00`. Null when it cannot be told apart safely.
 */
export function whatsappNumberOf(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  // Two numbers in one field ("98200 11111 / 98200 22222") are never merged into one.
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, '');
  const international = trimmed.startsWith('+') ? digits : digits.startsWith('00') ? digits.slice(2) : null;
  if (international !== null) return /^[1-9]\d{7,14}$/.test(international) ? international : null;
  const local = digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  if (/^[6-9]\d{9}$/.test(local)) return `91${local}`;
  return /^91[6-9]\d{9}$/.test(local) ? local : null;
}

/** Without a number, WhatsApp asks the user to pick a contact. */
export const whatsappUrl = (number: string | null, text: string): string => `https://wa.me/${number ?? ''}?text=${encodeURIComponent(text)}`;
