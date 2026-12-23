import { z } from 'zod';

import { PLAN_FEATURE_KEYS, PLAN_LIMIT_KEYS } from './keys.js';
import { referralCode } from './referrals.js';
import { listQuery, paginated } from '../pagination.js';

/** T-2201..T-2204: wire contracts for plans, subscriptions, bills and payments (M26). Money is a decimal string, a day is YYYY-MM-DD. */

const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const money = z.string().regex(/^\d{1,13}(\.\d{1,2})?$/);
const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  text(max)
    .nullish()
    .transform((v) => (v ? v : null));

export const planAudience = z.enum(['partner', 'company']);
export type PlanAudience = z.infer<typeof planAudience>;
export const planBillingCycle = z.enum(['month', 'year']);
export type PlanBillingCycle = z.infer<typeof planBillingCycle>;
/** `draft` cannot be given to a customer; `archived` keeps its customers but takes no new ones. */
export const planStatus = z.enum(['draft', 'active', 'archived']);
export type PlanStatus = z.infer<typeof planStatus>;
export const billingPartyType = z.enum(['platform', 'partner']);
export type BillingPartyType = z.infer<typeof billingPartyType>;

export const planFeatureKey = z.enum(PLAN_FEATURE_KEYS);
export const planLimitKey = z.enum(PLAN_LIMIT_KEYS);

export const planLimitValue = z.object({ key: planLimitKey, value: z.number().int().min(0).max(1_000_000_000) });
export type PlanLimitValue = z.infer<typeof planLimitValue>;

// ------------------------------------------------------------------- plans

const planShape = z.object({
  name: text(100).min(1),
  description: optionalText(500),
  billingCycle: planBillingCycle,
  /** Fixed price per billing cycle, before tax. */
  basePrice: money,
  /** Added for each active client company. Partner plans only. */
  pricePerClient: money,
  trialDays: z.number().int().min(0).max(90),
  /** Customers can pick it themselves; otherwise only staff can assign it. */
  isPublic: z.boolean(),
  sortOrder: z.number().int().min(0).max(9999),
  features: z.array(planFeatureKey).max(100),
  /** A limit that is not listed is unlimited. */
  limits: z.array(planLimitValue).max(50),
});

const uniqueKeys = (v: { features: string[]; limits: { key: string }[] }, ctx: z.RefinementCtx): void => {
  if (new Set(v.features).size !== v.features.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['features'], message: 'Duplicate feature.' });
  if (new Set(v.limits.map((l) => l.key)).size !== v.limits.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['limits'], message: 'Duplicate limit.' });
};

export const planCreateRequest = planShape
  .extend({ code: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,39}$/), audience: planAudience })
  .superRefine(uniqueKeys);
export type PlanCreateRequest = z.infer<typeof planCreateRequest>;

export const planUpdateRequest = planShape.extend({ version: z.number().int().min(1) }).superRefine(uniqueKeys);
export type PlanUpdateRequest = z.infer<typeof planUpdateRequest>;

export const planStatusRequest = z.object({ version: z.number().int().min(1), status: z.enum(['active', 'archived']) });
export type PlanStatusRequest = z.infer<typeof planStatusRequest>;

export const planView = z.object({
  id: uuid,
  ownerType: billingPartyType,
  ownerId: uuid.nullable(),
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  audience: planAudience,
  billingCycle: planBillingCycle,
  basePrice: z.string(),
  pricePerClient: z.string(),
  currency: z.string(),
  trialDays: z.number().int(),
  isPublic: z.boolean(),
  sortOrder: z.number().int(),
  status: planStatus,
  features: z.array(z.string()),
  limits: z.array(z.object({ key: z.string(), value: z.number() })),
  /** Customers on this plan now. */
  subscriberCount: z.number().int(),
  version: z.number().int(),
  updatedAt: z.string(),
});
export type PlanView = z.infer<typeof planView>;

export const planListQuery = z.object({ status: z.enum(['draft', 'active', 'archived', 'all']).default('all'), audience: planAudience.optional() });
export type PlanListQuery = z.infer<typeof planListQuery>;
export const planListResponse = z.object({ items: z.array(planView) });
export type PlanListResponse = z.infer<typeof planListResponse>;

/** What a customer sees of a plan it can pick. */
export const planOffer = planView.pick({
  id: true,
  name: true,
  description: true,
  billingCycle: true,
  basePrice: true,
  pricePerClient: true,
  currency: true,
  features: true,
  limits: true,
});
export type PlanOffer = z.infer<typeof planOffer>;

// ----------------------------------------------------------- subscriptions

/**
 * Worked out from dates, never stored, so it cannot go stale: `trial_ended` and `suspended` are read-only,
 * `ended` is a cancelled subscription whose paid time has run out (read-only too). Data is never deleted.
 */
export const subscriptionState = z.enum(['trialing', 'trial_ended', 'active', 'past_due', 'suspended', 'cancelled', 'ended']);
export type SubscriptionState = z.infer<typeof subscriptionState>;

export const subscriptionSubject = z.object({ type: planAudience, id: uuid, name: z.string() });
export type SubscriptionSubject = z.infer<typeof subscriptionSubject>;

export const usageMeter = z.object({ key: planLimitKey, used: z.number(), limit: z.number().nullable(), level: z.enum(['ok', 'warning', 'reached']) });
export type UsageMeter = z.infer<typeof usageMeter>;

export const billingInvoiceStatus = z.enum(['open', 'paid', 'void']);
export type BillingInvoiceStatus = z.infer<typeof billingInvoiceStatus>;

export const billingInvoiceView = z.object({
  id: uuid,
  number: z.string(),
  subscriptionId: uuid,
  subject: subscriptionSubject,
  planName: z.string(),
  billingCycle: planBillingCycle,
  /** `activation` starts a subscription once it is paid; `period` bills time that has begun. */
  kind: z.enum(['activation', 'period']),
  status: billingInvoiceStatus,
  issuedOn: day,
  dueOn: day,
  periodStart: day.nullable(),
  periodEnd: day.nullable(),
  basePrice: z.string(),
  pricePerClient: z.string(),
  clientCount: z.number().int(),
  subtotal: z.string(),
  taxLabel: z.string().nullable(),
  taxRate: z.string().nullable(),
  taxAmount: z.string(),
  total: z.string(),
  /** The part of `total` paid with referral money off, and what is left to pay. */
  creditApplied: z.string(),
  payable: z.string(),
  currency: z.string(),
  paidOn: day.nullable(),
  /** `credit` = referral money off covered all of it. */
  paidVia: z.enum(['gateway', 'manual', 'credit']).nullable(),
  paymentReference: z.string().nullable(),
  voidReason: z.string().nullable(),
  seller: z.object({ name: z.string().nullable(), address: z.string().nullable(), taxId: z.string().nullable() }),
});
export type BillingInvoiceView = z.infer<typeof billingInvoiceView>;

export const subscriptionSummary = z.object({
  id: uuid,
  subject: subscriptionSubject,
  plan: z.object({ id: uuid, name: z.string(), billingCycle: planBillingCycle }),
  nextPlan: z.object({ id: uuid, name: z.string() }).nullable(),
  state: subscriptionState,
  /** Cancelled earlier, whatever the state is now (an unpaid bill can make it `past_due` or `suspended`). */
  cancelled: z.boolean(),
  readOnly: z.boolean(),
  trialEndsAt: z.string().nullable(),
  currentPeriodStart: day.nullable(),
  currentPeriodEnd: day.nullable(),
  /** The first day changes stop working if nothing is paid, when that day is known. */
  readOnlyFrom: day.nullable(),
  amountDue: z.string(),
  version: z.number().int(),
  createdAt: z.string(),
});
export type SubscriptionSummary = z.infer<typeof subscriptionSummary>;

export const subscriptionDetail = subscriptionSummary.extend({
  usage: z.array(usageMeter),
  features: z.array(z.string()),
  invoices: z.array(billingInvoiceView),
});
export type SubscriptionDetail = z.infer<typeof subscriptionDetail>;

export const subscriptionListQuery = listQuery.extend({ state: subscriptionState.optional(), subjectType: planAudience.optional() });
export type SubscriptionListQuery = z.infer<typeof subscriptionListQuery>;
export const subscriptionListResponse = paginated(subscriptionSummary);
export type SubscriptionListResponse = z.infer<typeof subscriptionListResponse>;

/** Customers without a subscription, for the "give a plan" picker. */
export const subscriptionCandidateQuery = z.object({ subjectType: planAudience, search: z.string().trim().max(100).optional(), limit: z.coerce.number().int().min(1).max(100).default(20) });
export type SubscriptionCandidateQuery = z.infer<typeof subscriptionCandidateQuery>;
export const subscriptionCandidateResponse = z.object({
  items: z.array(subscriptionSubject),
  /** Everyone who matches, also beyond `limit`. */
  total: z.number().int(),
});
export type SubscriptionCandidateResponse = z.infer<typeof subscriptionCandidateResponse>;

export const subscriptionCreateRequest = z.object({
  subjectType: planAudience,
  subjectId: uuid,
  planId: uuid,
  /** `trial` uses the plan's trial days; `bill_now` starts today and issues the first bill. */
  start: z.enum(['trial', 'bill_now']),
  /** The code of the customer who recommended us. Platform customers only. */
  referralCode: referralCode.optional(),
});
export type SubscriptionCreateRequest = z.infer<typeof subscriptionCreateRequest>;

/** M43: the same plan for many client companies at once. Every one of them gets it, or none does. */
export const SUBSCRIPTION_BULK_MAX = 100;
export const subscriptionBulkCreateRequest = z.object({
  subjectIds: z
    .array(uuid)
    .min(1)
    .max(SUBSCRIPTION_BULK_MAX)
    .refine((ids) => new Set(ids).size === ids.length, 'Duplicate customer.'),
  planId: uuid,
  start: z.enum(['trial', 'bill_now']),
});
export type SubscriptionBulkCreateRequest = z.infer<typeof subscriptionBulkCreateRequest>;
export const subscriptionBulkCreateResponse = z.object({ created: z.number().int() });
export type SubscriptionBulkCreateResponse = z.infer<typeof subscriptionBulkCreateResponse>;

export const subscriptionVersionRequest = z.object({ version: z.number().int().min(1) });
export type SubscriptionVersionRequest = z.infer<typeof subscriptionVersionRequest>;
export const subscriptionChangePlanRequest = subscriptionVersionRequest.extend({ planId: uuid, when: z.enum(['now', 'renewal']) });
export type SubscriptionChangePlanRequest = z.infer<typeof subscriptionChangePlanRequest>;
export const subscriptionExtendTrialRequest = subscriptionVersionRequest.extend({ days: z.number().int().min(1).max(90) });
export type SubscriptionExtendTrialRequest = z.infer<typeof subscriptionExtendTrialRequest>;

// ------------------------------------------------------- bills and settings

export const billingInvoiceListQuery = listQuery.extend({ status: z.enum(['open', 'overdue', 'paid', 'void']).optional() });
export type BillingInvoiceListQuery = z.infer<typeof billingInvoiceListQuery>;
export const billingInvoiceListResponse = paginated(billingInvoiceView);
export type BillingInvoiceListResponse = z.infer<typeof billingInvoiceListResponse>;

export const billingMarkPaidRequest = z.object({ paidOn: day, reference: text(200).min(1) });
export type BillingMarkPaidRequest = z.infer<typeof billingMarkPaidRequest>;
export const billingVoidRequest = z.object({ reason: text(500).min(3) });
export type BillingVoidRequest = z.infer<typeof billingVoidRequest>;

export const billingSettingsView = z.object({
  numberPrefix: z.string(),
  paymentTermsDays: z.number().int(),
  graceDays: z.number().int(),
  sellerName: z.string().nullable(),
  sellerAddress: z.string().nullable(),
  sellerTaxId: z.string().nullable(),
  /** Printed on bills, for example "GST". Null together with the rate = no tax is added. */
  taxLabel: z.string().nullable(),
  taxRate: z.string().nullable(),
  /** How to pay by bank transfer, shown on every open bill. */
  paymentInstructions: z.string().nullable(),
  onlinePayment: z.enum(['off', 'test']),
  /** M43, partners only: its own company, in whose books its fees are invoiced with GST (Q-PLAN-06 A). */
  houseCompany: z.object({ id: uuid, name: z.string() }).nullable(),
  version: z.number().int(),
});
export type BillingSettingsView = z.infer<typeof billingSettingsView>;

export const billingSettingsRequest = z
  .object({
    version: z.number().int().min(1),
    numberPrefix: z.string().trim().regex(/^[A-Z0-9][A-Z0-9/-]{0,9}$/),
    paymentTermsDays: z.number().int().min(0).max(90),
    graceDays: z.number().int().min(0).max(180),
    sellerName: optionalText(200),
    sellerAddress: optionalText(500),
    sellerTaxId: optionalText(30),
    taxLabel: optionalText(30),
    taxRate: z
      .string()
      .regex(/^\d{1,2}(\.\d{1,2})?$/)
      .nullish()
      .transform((v) => v ?? null),
    paymentInstructions: optionalText(1000),
    houseCompanyId: uuid.nullish().transform((v) => v ?? null),
  })
  .superRefine((v, ctx) => {
    if ((v.taxLabel === null) !== (v.taxRate === null)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [v.taxLabel === null ? 'taxLabel' : 'taxRate'], message: 'Set the tax name and rate together.' });
  });
export type BillingSettingsRequest = z.infer<typeof billingSettingsRequest>;

// ---------------------------------------------------------- customer's side

/** GET /me/entitlements: what the acting company, firm or partner may use now. */
export const entitlementsView = z.object({
  /** False when no plan applies: everything is open and nothing is counted. */
  hasPlan: z.boolean(),
  planName: z.string().nullable(),
  state: subscriptionState.nullable(),
  readOnly: z.boolean(),
  trialEndsAt: z.string().nullable(),
  readOnlyFrom: day.nullable(),
  /** Plan features that are NOT included. Unknown keys are included, so an older client never locks a page by mistake. */
  lockedFeatures: z.array(z.string()),
  usage: z.array(usageMeter),
  /** Who sold the plan: only then does the billing page show prices to this caller. */
  managedBy: z.enum(['self', 'partner']).nullable(),
});
export type EntitlementsView = z.infer<typeof entitlementsView>;

export const billingOverview = z.object({
  subscription: subscriptionDetail.nullable(),
  /** Set when a partner holds the plan that covers this company. */
  managedByPartner: z.string().nullable(),
  offers: z.array(planOffer),
  /** When a newly picked plan starts: at the next renewal, or once its bill is paid. */
  pickStarts: z.enum(['renewal', 'payment']),
  paymentInstructions: z.string().nullable(),
  onlinePayment: z.enum(['off', 'test']),
});
export type BillingOverview = z.infer<typeof billingOverview>;

export const billingChoosePlanRequest = subscriptionVersionRequest.extend({ planId: uuid });
export type BillingChoosePlanRequest = z.infer<typeof billingChoosePlanRequest>;
export const billingCheckoutResponse = z.object({ checkoutUrl: z.string() });
export type BillingCheckoutResponse = z.infer<typeof billingCheckoutResponse>;

export const billingIdParams = z.object({ id: uuid });

// ----------------------------------------------- M43: a partner's fees in its own books

/** What a client was billed, seen from the partner's own company: does it have a GST invoice yet? */
export const clientFeeView = z.object({
  billId: uuid,
  billNumber: z.string(),
  clientName: z.string(),
  planName: z.string(),
  issuedOn: day,
  periodStart: day.nullable(),
  periodEnd: day.nullable(),
  /** Before tax: the invoice line. The GST comes from the item the user picks. */
  subtotal: z.string(),
  /** What the client was asked to pay. */
  total: z.string(),
  billStatus: billingInvoiceStatus,
  invoice: z.object({ id: uuid, number: z.string().nullable(), status: z.enum(['draft', 'posted']), total: z.string() }).nullable(),
});
export type ClientFeeView = z.infer<typeof clientFeeView>;
export const clientFeeListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  status: z.enum(['waiting', 'invoiced']).default('waiting'),
});
export type ClientFeeListQuery = z.infer<typeof clientFeeListQuery>;
export const clientFeeListResponse = paginated(clientFeeView).extend({
  /** False when this company is not a partner's own company: the page has nothing to show. */
  isHouseCompany: z.boolean(),
});
export type ClientFeeListResponse = z.infer<typeof clientFeeListResponse>;

export const CLIENT_FEE_INVOICES_MAX = 50;
export const clientFeeInvoicesRequest = z.object({
  billIds: z
    .array(uuid)
    .min(1)
    .max(CLIENT_FEE_INVOICES_MAX)
    .refine((ids) => new Set(ids).size === ids.length, 'Duplicate bill.'),
  /** The service item for the fee: its HSN/SAC code and GST rate are what the invoice uses. */
  itemId: uuid,
});
export type ClientFeeInvoicesRequest = z.infer<typeof clientFeeInvoicesRequest>;
export const clientFeeInvoicesResponse = z.object({ created: z.number().int() });
export type ClientFeeInvoicesResponse = z.infer<typeof clientFeeInvoicesResponse>;
