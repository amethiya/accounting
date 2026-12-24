import { z } from 'zod';

import { CLIENT_REQUEST_FILE_TYPES } from '../client-portal/requests.js';
import { paginated } from '../pagination.js';
import { reviewActor } from '../review/read.js';

/**
 * The customer portal. An accountant's customer signs in with a login the accountant shared, sends papers by month and
 * kind, and keeps simple sales, purchases and stock. The accountant sees every customer's papers in one place.
 */

// ---------------------------------------------------------------- who gets the simple look

/**
 * The simple customer portal is shown to someone inside a company who may send papers but does not keep the books. The
 * same rule in the API, the menu and the home page.
 */
export function hasPortalLook(can: (key: string) => boolean): boolean {
  return can('portal.create') && !can('accounting.create');
}

// ---------------------------------------------------------------- login IDs

/** A login ID is an email, or a 10-digit Indian mobile number for people without one. */
const MOBILE_DOMAIN = 'mobile.invalid';
const MOBILE = /^(?:\+?91|0)?([6-9][0-9]{9})$/;

/** The mobile number in a login ID, without spaces or country code; null when it is not one. */
export function mobileOf(loginId: string): string | null {
  return MOBILE.exec(loginId.replace(/[\s()-]/g, ''))?.[1] ?? null;
}

/** What is stored as the account's email. `.invalid` can never be a real mailbox (RFC 2606). */
export function loginIdToEmail(loginId: string): string {
  const mobile = mobileOf(loginId);
  return mobile ? `${mobile}@${MOBILE_DOMAIN}` : loginId.trim().toLowerCase();
}

/** What people see and type: the mobile number again, or the email itself. */
export function emailToLoginId(email: string): string {
  return email.endsWith(`@${MOBILE_DOMAIN}`) ? email.slice(0, -MOBILE_DOMAIN.length - 1) : email;
}

/**
 * True when a password is only the person's own login ID, email or mobile number. Whoever knows the login would guess it
 * first.
 */
export function isOwnLoginAsPassword(password: string, email: string): boolean {
  const typed = password.trim().toLowerCase();
  const mobile = mobileOf(emailToLoginId(email));
  return typed === email.toLowerCase() || (mobile !== null && mobileOf(typed) === mobile);
}

/** False for an account that signs in with a mobile number: nothing can be mailed to it. */
export const canReceiveEmail = (email: string): boolean => !email.endsWith(`@${MOBILE_DOMAIN}`);

const emailShape = z.string().email().max(254);
/** Accepts an email or a mobile number and gives back the stored email. */
export const loginId = z
  .string()
  .trim()
  .min(1)
  .max(254)
  .refine((v) => mobileOf(v) !== null || (emailShape.safeParse(v).success && canReceiveEmail(v.toLowerCase())), { message: 'LOGIN_ID_INVALID' })
  .transform(loginIdToEmail);

// ---------------------------------------------------------------- papers

export const PORTAL_UPLOAD_KINDS = ['sales_bill', 'purchase_bill', 'expense', 'bank_statement', 'other'] as const;
export const portalUploadKind = z.enum(PORTAL_UPLOAD_KINDS);
export type PortalUploadKind = z.infer<typeof portalUploadKind>;

/** new: waiting for the accountant. done: dealt with. resend: the customer must send it again. */
export const PORTAL_UPLOAD_STATUSES = ['new', 'done', 'resend'] as const;
export const portalUploadStatus = z.enum(PORTAL_UPLOAD_STATUSES);
export type PortalUploadStatus = z.infer<typeof portalUploadStatus>;

export const PORTAL_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
export const PORTAL_FILES_PER_UPLOAD = 20;
export const PORTAL_UPLOAD_TYPES = CLIENT_REQUEST_FILE_TYPES;
export const PORTAL_NOTE_MAX = 500;
export const PORTAL_REASON_MAX = 300;
export const PORTAL_DOWNLOAD_MAX_FILES = 200;
export const PORTAL_DOWNLOAD_MAX_BYTES = 300 * 1024 * 1024;

const id = z.string().uuid();
/** YYYY-MM */
export const portalPeriod = z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/);

export const portalUploadFields = z
  .object({ kind: portalUploadKind, period: portalPeriod, note: z.string().trim().max(PORTAL_NOTE_MAX).optional() })
  .strict();
export type PortalUploadFields = z.infer<typeof portalUploadFields>;

const uploadFilters = {
  kind: portalUploadKind.optional(),
  status: portalUploadStatus.optional(),
  period: portalPeriod.optional(),
  search: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
};
export const portalUploadListQuery = z.object(uploadFilters);
export type PortalUploadListQuery = z.infer<typeof portalUploadListQuery>;

export const portalUploadView = z.object({
  id,
  kind: portalUploadKind,
  period: z.string(),
  note: z.string().nullable(),
  fileName: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int(),
  status: portalUploadStatus,
  /** Why it must be sent again. */
  statusReason: z.string().nullable(),
  statusAt: z.string().nullable(),
  /** Sent in the app, or as a WhatsApp message. */
  source: z.enum(['app', 'whatsapp']),
  /** What it became in the books, when it was put to use from here. */
  used: z.object({ as: z.enum(['statement', 'expense_receipt']), id }).nullable(),
  uploadedBy: reviewActor,
  createdAt: z.string(),
  canRemove: z.boolean(),
});
export type PortalUploadView = z.infer<typeof portalUploadView>;

export const portalUploadCounts = z.object({ new: z.number().int(), done: z.number().int(), resend: z.number().int() });
export type PortalUploadCounts = z.infer<typeof portalUploadCounts>;

export const portalUploadListResponse = paginated(portalUploadView).extend({ counts: portalUploadCounts });
export type PortalUploadListResponse = z.infer<typeof portalUploadListResponse>;

export const portalUploadResponse = z.object({
  files: z.array(portalUploadView),
  /** Names of files that were left out because the same file was sent before. */
  duplicates: z.array(z.string()),
});
export type PortalUploadResponse = z.infer<typeof portalUploadResponse>;

const kindCounts = z.object({
  sales_bill: z.number().int(),
  purchase_bill: z.number().int(),
  expense: z.number().int(),
  bank_statement: z.number().int(),
  other: z.number().int(),
});
export type PortalKindCounts = z.infer<typeof kindCounts>;

export const portalSummaryView = z.object({
  /** Who the papers go to. Null when no accounting firm looks after this company. */
  accountant: z.string().nullable(),
  counts: portalUploadCounts,
  /** Newest month first, always the last six, a month with nothing sent included. */
  months: z.array(z.object({ period: z.string(), kinds: kindCounts })),
});
export type PortalSummaryView = z.infer<typeof portalSummaryView>;

export const portalUploadIdParams = z.object({ id });
export const portalContentQuery = z.object({ inline: z.enum(['1']).optional() });

const ids = z.array(id).min(1).max(PORTAL_DOWNLOAD_MAX_FILES);
export const portalStatusBody = z.discriminatedUnion('status', [
  z.object({ status: z.literal('new'), ids }).strict(),
  z.object({ status: z.literal('done'), ids }).strict(),
  z.object({ status: z.literal('resend'), ids, reason: z.string().trim().min(3).max(PORTAL_REASON_MAX) }).strict(),
]);
export type PortalStatusBody = z.infer<typeof portalStatusBody>;
export const portalStatusResponse = z.object({ updated: z.number().int() });

export const portalUseBody = z.discriminatedUnion('as', [
  z.object({ as: z.literal('statement'), bankAccountId: id, password: z.string().min(1).max(128).optional() }).strict(),
  z.object({ as: z.literal('expense_receipt') }).strict(),
]);
export type PortalUseBody = z.infer<typeof portalUseBody>;

export const portalDownloadBody = z.object({ ids }).strict();
export type PortalDownloadBody = z.infer<typeof portalDownloadBody>;

// ---------------------------------------------------------------- the accountant's side

export const practiceUploadListQuery = z.object({ ...uploadFilters, companyId: id.optional() });
export type PracticeUploadListQuery = z.infer<typeof practiceUploadListQuery>;
export const practiceUploadView = portalUploadView.omit({ canRemove: true }).extend({ company: z.object({ id, name: z.string() }) });
export type PracticeUploadView = z.infer<typeof practiceUploadView>;
export const practiceUploadListResponse = paginated(practiceUploadView).extend({ counts: portalUploadCounts });
export type PracticeUploadListResponse = z.infer<typeof practiceUploadListResponse>;

export const CUSTOMER_SIZES = ['small', 'medium', 'large'] as const;
export const customerSize = z.enum(CUSTOMER_SIZES);
export type CustomerSize = z.infer<typeof customerSize>;

/** new_papers: something waits for you. nothing_sent: no papers for the month yet. no_login: cannot sign in yet. */
export const PRACTICE_CUSTOMER_FILTERS = ['new_papers', 'nothing_sent', 'no_login'] as const;
export const practiceCustomerFilter = z.enum(PRACTICE_CUSTOMER_FILTERS);
export type PracticeCustomerFilter = z.infer<typeof practiceCustomerFilter>;
export const PRACTICE_CUSTOMER_SORTS = ['name', 'newest', 'most_new'] as const;

export const practiceCustomerListQuery = z.object({
  /** The month the "sent" columns are about. */
  period: portalPeriod,
  search: z.string().trim().min(1).max(100).optional(),
  size: z.enum([...CUSTOMER_SIZES, 'unset']).optional(),
  show: practiceCustomerFilter.optional(),
  sort: z.enum(PRACTICE_CUSTOMER_SORTS).default('name'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type PracticeCustomerListQuery = z.infer<typeof practiceCustomerListQuery>;

export const practiceCustomerView = z.object({
  id,
  name: z.string(),
  gstin: z.string().nullable(),
  size: customerSize.nullable(),
  /** People at the customer who can sign in now. */
  logins: z.number().int(),
  lastSignInAt: z.string().nullable(),
  newPapers: z.number().int(),
  sent: kindCounts,
  lastPaperAt: z.string().nullable(),
});
export type PracticeCustomerView = z.infer<typeof practiceCustomerView>;
export const practiceCustomerListResponse = paginated(practiceCustomerView).extend({
  /** Over every customer the person can reach, whatever the filters. */
  totals: z.object({ customers: z.number().int(), newPapers: z.number().int(), withNewPapers: z.number().int(), nothingSent: z.number().int(), noLogin: z.number().int() }),
});
export type PracticeCustomerListResponse = z.infer<typeof practiceCustomerListResponse>;

export const customerSizeBody = z.object({ companyIds: z.array(id).min(1).max(200), size: customerSize.nullable() }).strict();
export type CustomerSizeBody = z.infer<typeof customerSizeBody>;
export const customerSizeResponse = z.object({ updated: z.number().int() });

// ---------------------------------------------------------------- logins

/** simple: the customer portal. full: owner of the company, with the whole app. */
export const PORTAL_ACCESS = ['simple', 'full'] as const;
export const portalAccess = z.enum(PORTAL_ACCESS);
export type PortalAccess = z.infer<typeof portalAccess>;
export const PORTAL_ROLE_SLUGS: Record<PortalAccess, string> = { simple: 'portal-customer', full: 'business-owner' };
export const PORTAL_PASSWORD_DAYS = 14;
export const PORTAL_BULK_MAX = 50;

const fullName = z.string().trim().min(1).max(120);
const newLogin = { fullName, loginId, access: portalAccess.default('simple') };

export const customerLoginParams = z.object({ companyId: id });
export const createCustomerLoginBody = z.object(newLogin).strict();
export type CreateCustomerLoginBody = z.infer<typeof createCustomerLoginBody>;
export type CreateCustomerLoginInput = z.input<typeof createCustomerLoginBody>;

export const customerLoginView = z.object({
  id,
  fullName: z.string(),
  loginId: z.string(),
  access: portalAccess,
  /** off: cannot open this company any more. waiting: has not signed in yet. expired: the starting password ran out. */
  state: z.enum(['active', 'waiting', 'expired', 'off']),
  lastSignInAt: z.string().nullable(),
  createdAt: z.string(),
  /** False when the login is the owner's own business, or is used somewhere this firm does not look after. */
  canReset: z.boolean(),
  canTurnOff: z.boolean(),
});
export type CustomerLoginView = z.infer<typeof customerLoginView>;
export const customerLoginList = z.object({ logins: z.array(customerLoginView), canManage: z.boolean(), canGiveFullAccess: z.boolean() });
export type CustomerLoginList = z.infer<typeof customerLoginList>;

export const customerLoginSecret = z.object({
  login: customerLoginView,
  /** Shown once. Null when the person already had a login here and keeps their own password. */
  password: z.string().nullable(),
});
export type CustomerLoginSecret = z.infer<typeof customerLoginSecret>;

export const bulkCustomerLoginBody = z
  .object({ logins: z.array(z.object({ companyId: id, fullName, loginId }).strict()).min(1).max(PORTAL_BULK_MAX) })
  .strict();
export type BulkCustomerLoginBody = z.infer<typeof bulkCustomerLoginBody>;
export type BulkCustomerLoginInput = z.input<typeof bulkCustomerLoginBody>;
export const bulkCustomerLoginResponse = z.object({
  results: z.array(
    z.object({
      companyId: id,
      loginId: z.string(),
      password: z.string().nullable(),
      /** The error reason when this row was not created; the other rows are kept. */
      failed: z.string().nullable(),
    }),
  ),
});
export type BulkCustomerLoginResponse = z.infer<typeof bulkCustomerLoginResponse>;
