import type {
  BillingInvoiceListQuery, BillingInvoiceListResponse, BillingInvoiceView, BillingMarkPaidRequest, BillingSettingsRequest, BillingSettingsView, SubscriptionBulkCreateRequest,
  SubscriptionBulkCreateResponse, SubscriptionCandidateQuery,
  SubscriptionCandidateResponse, SubscriptionChangePlanRequest, SubscriptionCreateRequest, SubscriptionDetail, SubscriptionListQuery, SubscriptionListResponse, SubscriptionSummary,
} from '@books/shared';
import { Decimal } from 'decimal.js';
import type { Pool } from 'pg';

import { onlinePaymentMode } from './billing.gateway.js';
import { amountsOf, firstPeriod, nextPeriod, type Anchored } from './billing.periods.js';
import * as repo from './billing.repository.js';
import type { BillRow, SubscriptionRow } from './billing.repository.js';
import type { BillingCtx, Issuer, Subject } from './billing.types.js';
import * as plansRepo from './plans.repository.js';
import * as referrals from './referrals.service.js';
import { addDays, isReadOnlyState, readOnlyFrom, usageMeters } from './subscriptions.entitlements.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { escapeLike } from '../../lib/sql.js';
import { recordOnAcrossScopes } from '../audit/audit.service.js';
import { parseSort, toPaginated } from '../tenancy/tenancy.service.js';
import { setSessionVars } from '../tenancy/tenancy.session.js';

/**
 * T-2203 (M26): subscriptions and their bills, seen from the seller's side. `ctx.issuer` is the seller: the platform now,
 * a partner when it resells (M43). Every function runs in the caller's transaction, so another module can create a
 * subscription together with its own rows. The customer's own actions are in `billing.customer.ts` and use the same steps.
 *
 * One rule of order: lock the subscription, then the bill, then the settings row (it hands out bill numbers).
 */

// ------------------------------------------------------------------------ views

const issuerOf = (row: { issuer_type: 'platform' | 'partner'; issuer_id: string | null }): Issuer =>
  row.issuer_type === 'partner' && row.issuer_id ? { type: 'partner', id: row.issuer_id } : { type: 'platform', id: null };

export const subjectOf = (row: { subject_type: Subject['type']; subject_id: string }): Subject => ({ type: row.subject_type, id: row.subject_id });

export function toSummary(row: SubscriptionRow): SubscriptionSummary {
  return {
    id: row.id,
    subject: { type: row.subject_type, id: row.subject_id, name: row.subject_name },
    plan: { id: row.plan_id, name: row.plan_name, billingCycle: row.billing_cycle },
    nextPlan: row.next_plan_id ? { id: row.next_plan_id, name: row.next_plan_name ?? '' } : null,
    state: row.state,
    cancelled: row.status === 'cancelled',
    readOnly: isReadOnlyState(row.state),
    trialEndsAt: row.trial_ends_at && row.current_period_start === null ? row.trial_ends_at.toISOString() : null,
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    readOnlyFrom: readOnlyFrom({ state: row.state, trialEndsAt: row.trial_ends_at, periodEnd: row.current_period_end, oldestDue: row.oldest_due, graceDays: row.grace_days }),
    amountDue: row.amount_due,
    version: row.version,
    createdAt: row.created_at.toISOString(),
  };
}

export function toBillView(row: BillRow): BillingInvoiceView {
  return {
    id: row.id,
    number: row.number,
    subscriptionId: row.subscription_id,
    subject: { type: row.subject_type, id: row.subject_id, name: row.subject_name },
    planName: row.plan_name,
    billingCycle: row.billing_cycle,
    kind: row.kind,
    status: row.status,
    issuedOn: row.issued_on,
    dueOn: row.due_on,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    basePrice: row.base_price,
    pricePerClient: row.price_per_client,
    clientCount: row.client_count,
    subtotal: row.subtotal,
    taxLabel: row.tax_label,
    taxRate: row.tax_rate,
    taxAmount: row.tax_amount,
    total: row.total,
    creditApplied: row.credit_applied,
    payable: row.payable,
    currency: row.currency,
    paidOn: row.paid_on,
    paidVia: row.paid_via,
    paymentReference: row.payment_reference,
    voidReason: row.void_reason,
    seller: { name: row.seller_name, address: row.seller_address, taxId: row.seller_tax_id },
  };
}

export async function toDetail(ctx: BillingCtx, row: SubscriptionRow): Promise<SubscriptionDetail> {
  const plan = await mustFindPlan(ctx, row.plan_id);
  const limits = new Map(Object.entries(plan.limits).map(([k, v]) => [k, Number(v)]));
  return {
    ...toSummary(row),
    features: plan.features,
    usage: await usageMeters(ctx.client, row.subject_type, row.subject_id, limits),
    invoices: (await repo.listBillsOfSubject(ctx.client, subjectOf(row), issuerOf(row))).map(toBillView),
  };
}

// ---------------------------------------------------------------------- helpers

async function audit(ctx: BillingCtx, action: string, entityType: string, entityId: string, summary: Record<string, unknown>, companyId: string | null = null): Promise<void> {
  await recordOnAcrossScopes(
    ctx.client,
    { action, scopeType: ctx.issuer.type, scopeId: ctx.issuer.id, companyId, entityType, entityId, summary },
    { ip: ctx.actor.ip, requestId: ctx.actor.requestId, userId: ctx.actor.userId ?? undefined },
  );
}

const companyOf = (row: { subject_type: Subject['type']; subject_id: string }): string | null => (row.subject_type === 'company' ? row.subject_id : null);

async function mustFindPlan(ctx: BillingCtx, id: string): Promise<plansRepo.PlanRow> {
  const plan = await plansRepo.find(ctx.client, ctx.issuer, id);
  if (!plan) throw new AppError('PLAN_NOT_FOUND');
  return plan;
}

/** A plan this seller may give to this kind of customer today. */
export async function sellablePlan(ctx: BillingCtx, id: string, audience: Subject['type']): Promise<plansRepo.PlanRow> {
  const plan = await mustFindPlan(ctx, id);
  if (plan.status !== 'active' || plan.audience !== audience) throw new AppError('PLAN_NOT_AVAILABLE');
  return plan;
}

function sameIssuer(ctx: BillingCtx, row: { issuer_type: string; issuer_id: string | null }): boolean {
  return row.issuer_type === ctx.issuer.type && row.issuer_id === ctx.issuer.id;
}

export async function lockSubscription(ctx: BillingCtx, id: string, version?: number): Promise<SubscriptionRow> {
  const row = await repo.lockSubscription(ctx.client, id);
  if (!row || row.ended_at !== null || !sameIssuer(ctx, row)) throw new AppError('SUBSCRIPTION_NOT_FOUND');
  if (version !== undefined && row.version !== version) throw new AppError('SUBSCRIPTION_VERSION_CONFLICT');
  return row;
}

const stateInvalid = (row: SubscriptionRow) => new AppError('SUBSCRIPTION_STATE_INVALID', { state: row.state });

/** A plan that costs nothing: its time is not paid for, so nobody has to wait for it to run out. */
export async function isFreePlan(ctx: BillingCtx, planId: string): Promise<boolean> {
  const plan = await mustFindPlan(ctx, planId);
  return new Decimal(plan.base_price).isZero() && new Decimal(plan.price_per_client).isZero();
}

/** Null when the plan costs nothing. Comes back paid when referral credit covers all of it. The client companies are counted now; ones added later are on the next bill. */
export async function issueBill(ctx: BillingCtx, sub: SubscriptionRow, planId: string, kind: 'activation' | 'period', period: { start: string; end: string } | null): Promise<BillRow | null> {
  const plan = await mustFindPlan(ctx, planId);
  const perClient = !new Decimal(plan.price_per_client).isZero();
  const clientCount = perClient && sub.subject_type === 'partner' ? await repo.clientCount(ctx.client, sub.subject_id) : 0;
  const settings = await repo.getSettings(ctx.client, ctx.issuer, true);
  const amounts = amountsOf({ basePrice: plan.base_price, pricePerClient: plan.price_per_client, clientCount, taxRate: settings.tax_rate });
  if (new Decimal(amounts.total).isZero()) return null;

  const issuedOn = await repo.today(ctx.client);
  const id = await repo.insertBill(ctx.client, {
    issuer: ctx.issuer,
    number: `${settings.number_prefix}${settings.next_number.padStart(5, '0')}`,
    subscriptionId: sub.id,
    planId: plan.id,
    planName: plan.name,
    billingCycle: plan.billing_cycle,
    subjectName: sub.subject_name,
    settings,
    kind,
    issuedOn,
    dueOn: addDays(issuedOn, settings.payment_terms_days),
    period,
    basePrice: plan.base_price,
    pricePerClient: plan.price_per_client,
    clientCount,
    ...amounts,
  });
  await repo.takeNumber(ctx.client, settings.id);
  // The settings row is locked, so two bills cannot spend the same credit.
  const credit = await referrals.takeCredit(ctx, subjectOf(sub), id, amounts.total);
  const bill = (await repo.findBill(ctx.client, id))!;
  await audit(ctx, AUDIT_ACTIONS.BILLING_INVOICE_ISSUED, 'billing_invoice', id, { number: bill.number, total: bill.total, credit, plan: plan.name, customer: sub.subject_name, clientCount }, companyOf(sub));
  // Nothing is left to pay, so nobody has to press anything for the plan to start or go on.
  if (new Decimal(bill.payable).isZero()) return settleBill(ctx, id, { paidOn: issuedOn, via: 'credit', reference: bill.number });
  return bill;
}

export async function voidOpenActivation(ctx: BillingCtx, subscriptionId: string, reason: string): Promise<void> {
  const open = await repo.findOpenActivation(ctx.client, subscriptionId);
  if (!open) return;
  await repo.voidBill(ctx.client, open.id, reason, ctx.actor.userId);
  await referrals.returnCredit(ctx, subjectOf(open), open.id, open.credit_applied);
  await audit(ctx, AUDIT_ACTIONS.BILLING_INVOICE_VOIDED, 'billing_invoice', open.id, { number: open.number, reason }, companyOf(open));
}

/** Paid time starts today on `planId`. The caller bills for it, or has already been paid. */
export async function startPaidTime(ctx: BillingCtx, sub: SubscriptionRow, planId: string): Promise<Anchored> {
  const plan = await mustFindPlan(ctx, planId);
  const period = firstPeriod(await repo.today(ctx.client), plan.billing_cycle);
  await repo.patchSubscription(
    ctx.client,
    sub.id,
    { status: 'active', planId, nextPlanId: null, anchorDate: period.anchor, periodIndex: 0, periodStart: period.start, periodEnd: period.end, cancelledAt: null },
    ctx.actor.userId,
  );
  await audit(ctx, AUDIT_ACTIONS.SUBSCRIPTION_CHANGED, 'subscription', sub.id, { change: 'started', plan: plan.name, customer: sub.subject_name, until: period.end }, companyOf(sub));
  return period;
}

export async function startAndBill(ctx: BillingCtx, sub: SubscriptionRow, planId: string): Promise<void> {
  await voidOpenActivation(ctx, sub.id, 'Replaced');
  const period = await startPaidTime(ctx, sub, planId);
  await issueBill(ctx, sub, planId, 'period', period);
}

// ---------------------------------------------------------- seller: subscriptions

const SUB_SORT = { customer: 'subject_name', plan: 'plan_name', state: 'state', createdAt: 's.created_at', periodEnd: 's.current_period_end' };

export async function listSubscriptions(ctx: BillingCtx, q: SubscriptionListQuery): Promise<SubscriptionListResponse> {
  const sort = parseSort(q.sort, SUB_SORT, 'customer');
  const { rows, total } = await repo.listSubscriptions(ctx.client, ctx.issuer, {
    state: q.state ?? null,
    subjectType: q.subjectType ?? null,
    search: q.search ? `%${escapeLike(q.search)}%` : null,
    sortColumn: sort.column,
    sortDir: sort.dir,
    page: q.page,
    pageSize: q.pageSize,
  });
  return toPaginated(rows.map(toSummary), total, q.page, q.pageSize);
}

export async function listCandidates(ctx: BillingCtx, q: SubscriptionCandidateQuery): Promise<SubscriptionCandidateResponse> {
  if (ctx.issuer.type === 'partner' && q.subjectType === 'partner') return { items: [], total: 0 };
  const { rows, total } = await repo.listCandidates(ctx.client, ctx.issuer, q.subjectType, q.search ? `%${escapeLike(q.search)}%` : null, q.limit);
  return { items: rows.map((r) => ({ type: q.subjectType, id: r.id, name: r.name })), total };
}

export async function getSubscription(ctx: BillingCtx, id: string): Promise<SubscriptionDetail> {
  const row = await repo.findSubscription(ctx.client, id);
  if (!row || row.ended_at !== null || !sameIssuer(ctx, row)) throw new AppError('SUBSCRIPTION_NOT_FOUND');
  return toDetail(ctx, row);
}

/**
 * Gives a customer its plan, in the caller's transaction. A plan without trial days starts and is billed at once.
 * M43 calls this from its client onboarding with `issuer: { type: 'partner', id }`.
 */
export async function createSubscription(ctx: BillingCtx, body: SubscriptionCreateRequest): Promise<SubscriptionDetail> {
  const plan = await sellablePlan(ctx, body.planId, body.subjectType);
  const subject: Subject = { type: body.subjectType, id: body.subjectId };
  if (!(await repo.findSubject(ctx.client, ctx.issuer, subject))) throw new AppError('SUBSCRIPTION_SUBJECT_NOT_FOUND');

  const trialDays = body.start === 'trial' && plan.trial_days > 0 ? plan.trial_days : null;
  const period = trialDays === null ? firstPeriod(await repo.today(ctx.client), plan.billing_cycle) : null;
  const id = await repo.insertSubscription(ctx.client, { issuer: ctx.issuer, subject, planId: plan.id, trialDays, period, userId: ctx.actor.userId });
  if (!id) throw new AppError('SUBSCRIPTION_EXISTS');
  const row = (await repo.findSubscription(ctx.client, id))!;
  await audit(ctx, AUDIT_ACTIONS.SUBSCRIPTION_CREATED, 'subscription', id, { customer: row.subject_name, plan: plan.name, start: trialDays === null ? 'bill_now' : 'trial', trialDays }, companyOf(row));
  // Before the bill, so the new customer's money off is already on it.
  if (body.referralCode) await referrals.join(ctx, subject, body.referralCode);
  if (period) await issueBill(ctx, row, plan.id, 'period', period);
  return getSubscription(ctx, id);
}

/** M43: the same plan for many client companies, in one transaction: a partner with hundreds of clients does not add them one by one. */
export async function createSubscriptions(ctx: BillingCtx, body: SubscriptionBulkCreateRequest): Promise<SubscriptionBulkCreateResponse> {
  // One order for everybody, so two people doing this at once wait for each other instead of deadlocking.
  for (const subjectId of [...body.subjectIds].sort()) await createSubscription(ctx, { subjectType: 'company', subjectId, planId: body.planId, start: body.start });
  return { created: body.subjectIds.length };
}

/**
 * Change of plan by the seller. `now`: features and limits switch at once, the price from the next bill (no part-period
 * sums, Q-PLAN-14). `renewal`: everything switches when the current period ends. A trial always switches at once.
 */
export async function changePlan(ctx: BillingCtx, id: string, body: SubscriptionChangePlanRequest): Promise<SubscriptionDetail> {
  const sub = await lockSubscription(ctx, id, body.version);
  if (sub.status === 'cancelled') throw stateInvalid(sub);
  await switchPlan(ctx, sub, body.planId, sub.status === 'trialing' ? 'now' : body.when);
  return getSubscription(ctx, id);
}

export async function switchPlan(ctx: BillingCtx, sub: SubscriptionRow, planId: string, when: 'now' | 'renewal'): Promise<void> {
  // Picking the current plan again only withdraws a planned change, so it must work for an archived plan too.
  const plan = planId === sub.plan_id ? await mustFindPlan(ctx, planId) : await sellablePlan(ctx, planId, sub.subject_type);
  if (when === 'now') await voidOpenActivation(ctx, sub.id, 'Replaced');
  await repo.patchSubscription(ctx.client, sub.id, when === 'now' ? { planId, nextPlanId: null } : { nextPlanId: planId === sub.plan_id ? null : planId }, ctx.actor.userId);
  await audit(ctx, AUDIT_ACTIONS.SUBSCRIPTION_CHANGED, 'subscription', sub.id, { change: 'plan', when, previousPlan: sub.plan_name, plan: plan.name, customer: sub.subject_name }, companyOf(sub));
}

/** No more bills; the plan works until the paid or trial time is over, then changes stop. Bills already issued stay due. */
export async function cancelLocked(ctx: BillingCtx, sub: SubscriptionRow): Promise<void> {
  if (sub.status === 'cancelled') throw stateInvalid(sub);
  await voidOpenActivation(ctx, sub.id, 'Subscription cancelled');
  await repo.patchSubscription(ctx.client, sub.id, { status: 'cancelled', nextPlanId: null, cancelledAt: 'now' }, ctx.actor.userId);
  await audit(ctx, AUDIT_ACTIONS.SUBSCRIPTION_CHANGED, 'subscription', sub.id, { change: 'cancelled', customer: sub.subject_name }, companyOf(sub));
}

/** Takes a cancellation back while there is time left. */
export async function resumeLocked(ctx: BillingCtx, sub: SubscriptionRow): Promise<void> {
  if (sub.state !== 'cancelled') throw stateInvalid(sub);
  await repo.patchSubscription(ctx.client, sub.id, { status: sub.current_period_end === null ? 'trialing' : 'active', cancelledAt: null }, ctx.actor.userId);
  await audit(ctx, AUDIT_ACTIONS.SUBSCRIPTION_CHANGED, 'subscription', sub.id, { change: 'resumed', customer: sub.subject_name }, companyOf(sub));
}

export async function cancel(ctx: BillingCtx, id: string, version: number): Promise<SubscriptionDetail> {
  await cancelLocked(ctx, await lockSubscription(ctx, id, version));
  return getSubscription(ctx, id);
}

export async function resume(ctx: BillingCtx, id: string, version: number): Promise<SubscriptionDetail> {
  await resumeLocked(ctx, await lockSubscription(ctx, id, version));
  return getSubscription(ctx, id);
}

/** The seller ends the trial, or restarts a subscription that ran out: paid time starts today with a normal bill. */
export async function activate(ctx: BillingCtx, id: string, version: number): Promise<SubscriptionDetail> {
  const sub = await lockSubscription(ctx, id, version);
  if (sub.status !== 'trialing' && sub.state !== 'ended') throw stateInvalid(sub);
  await startAndBill(ctx, sub, sub.plan_id);
  return getSubscription(ctx, id);
}

export async function extendTrial(ctx: BillingCtx, id: string, version: number, days: number): Promise<SubscriptionDetail> {
  const sub = await lockSubscription(ctx, id, version);
  if (sub.status !== 'trialing') throw stateInvalid(sub);
  await repo.patchSubscription(ctx.client, id, { extendTrialDays: days }, ctx.actor.userId);
  await audit(ctx, AUDIT_ACTIONS.SUBSCRIPTION_CHANGED, 'subscription', id, { change: 'trial_extended', days, customer: sub.subject_name }, companyOf(sub));
  return getSubscription(ctx, id);
}

/** Takes the plan away altogether. The customer is then not limited by any plan (Q-PLAN-12); issued bills stay as they are. */
export async function end(ctx: BillingCtx, id: string, version: number): Promise<void> {
  const sub = await lockSubscription(ctx, id, version);
  await voidOpenActivation(ctx, id, 'Subscription ended');
  await repo.patchSubscription(ctx.client, id, { endedAt: 'now', nextPlanId: null }, ctx.actor.userId);
  await audit(ctx, AUDIT_ACTIONS.SUBSCRIPTION_ENDED, 'subscription', id, { customer: sub.subject_name, plan: sub.plan_name, stateBefore: sub.state }, companyOf(sub));
}

// ------------------------------------------------------------------ seller: bills

const BILL_SORT = { number: 'i.number', customer: 'i.subject_name', issuedOn: 'i.issued_on', dueOn: 'i.due_on', total: 'i.total', status: 'i.status' };

export async function listBills(ctx: BillingCtx, q: BillingInvoiceListQuery): Promise<BillingInvoiceListResponse> {
  const sort = parseSort(q.sort ?? 'issuedOn:desc', BILL_SORT, 'issuedOn');
  const { rows, total } = await repo.listBills(ctx.client, ctx.issuer, {
    status: q.status ?? null,
    search: q.search ? `%${escapeLike(q.search)}%` : null,
    sortColumn: sort.column,
    sortDir: sort.dir,
    page: q.page,
    pageSize: q.pageSize,
  });
  return toPaginated(rows.map(toBillView), total, q.page, q.pageSize);
}

/** Locks the subscription, then reads the bill again: whatever it says now cannot change under us. */
async function lockBill(ctx: BillingCtx, id: string): Promise<{ bill: BillRow; sub: SubscriptionRow }> {
  const seen = await repo.findBill(ctx.client, id);
  if (!seen || !sameIssuer(ctx, seen)) throw new AppError('BILLING_INVOICE_NOT_FOUND');
  const sub = await repo.lockSubscription(ctx.client, seen.subscription_id);
  const bill = await repo.findBill(ctx.client, id);
  if (!sub || !bill) throw new AppError('BILLING_INVOICE_NOT_FOUND');
  return { bill, sub };
}

/**
 * Money arrived for a bill: a person entered it, or the payment service confirmed it. Null when the bill is no longer
 * open, which the caller has to handle (refuse, or park the payment for finance).
 */
export async function settleBill(ctx: BillingCtx, id: string, p: { paidOn: string; via: 'gateway' | 'manual' | 'credit'; reference: string }): Promise<BillRow | null> {
  const { bill, sub } = await lockBill(ctx, id);
  if (bill.status !== 'open') return null;
  const started = bill.kind === 'activation' && sub.ended_at === null ? await startPaidTime(ctx, sub, bill.plan_id) : null;
  await repo.markBillPaid(ctx.client, id, { ...p, period: started }, ctx.actor.userId);
  await audit(ctx, AUDIT_ACTIONS.BILLING_INVOICE_PAID, 'billing_invoice', id, { number: bill.number, total: bill.total, paid: bill.payable, customer: bill.subject_name, via: p.via, paidOn: p.paidOn }, companyOf(bill));
  if (p.via !== 'credit') await referrals.rewardReferrer(ctx, subjectOf(bill), id);
  if (!started) await restartIfDue(ctx, sub);
  return repo.findBill(ctx.client, id);
}

/**
 * A customer that was stopped for not paying is not billed for the stopped time. Once nothing is overdue and the old
 * period is over, a new period starts today.
 */
async function restartIfDue(ctx: BillingCtx, before: SubscriptionRow): Promise<void> {
  if (before.state !== 'suspended' || before.status !== 'active' || before.ended_at !== null) return;
  const now = await repo.findSubscription(ctx.client, before.id);
  const today = await repo.today(ctx.client);
  if (!now || now.state === 'suspended' || now.current_period_end === null || now.current_period_end >= today) return;
  await startAndBill(ctx, now, now.next_plan_id ?? now.plan_id);
}

export async function markPaid(ctx: BillingCtx, id: string, body: BillingMarkPaidRequest): Promise<BillingInvoiceView> {
  const bill = await repo.findBill(ctx.client, id);
  if (!bill || !sameIssuer(ctx, bill)) throw new AppError('BILLING_INVOICE_NOT_FOUND');
  if (body.paidOn > (await repo.today(ctx.client)) || body.paidOn < bill.issued_on) {
    throw new AppError('BILLING_PAID_ON_INVALID', undefined, { fieldIssues: { paidOn: [{ code: 'DATE_RANGE_INVALID' }] } });
  }
  const paid = await settleBill(ctx, id, { paidOn: body.paidOn, via: 'manual', reference: body.reference });
  if (!paid) throw new AppError('BILLING_INVOICE_STATE_INVALID', { status: (await repo.findBill(ctx.client, id))!.status });
  return toBillView(paid);
}

/** Cancels an unpaid bill. The number stays used, so the series has no silent gap. */
export async function voidBill(ctx: BillingCtx, id: string, reason: string): Promise<BillingInvoiceView> {
  const { bill, sub } = await lockBill(ctx, id);
  if (bill.status !== 'open') throw new AppError('BILLING_INVOICE_STATE_INVALID', { status: bill.status });
  await repo.voidBill(ctx.client, id, reason, ctx.actor.userId);
  await referrals.returnCredit(ctx, subjectOf(bill), id, bill.credit_applied);
  await audit(ctx, AUDIT_ACTIONS.BILLING_INVOICE_VOIDED, 'billing_invoice', id, { number: bill.number, total: bill.total, customer: bill.subject_name, reason }, companyOf(bill));
  await restartIfDue(ctx, sub);
  return toBillView((await repo.findBill(ctx.client, id))!);
}

// --------------------------------------------------------------- seller: settings

async function toSettingsView(ctx: BillingCtx, row: repo.SettingsRow): Promise<BillingSettingsView> {
  return {
    numberPrefix: row.number_prefix,
    paymentTermsDays: row.payment_terms_days,
    graceDays: row.grace_days,
    sellerName: row.seller_name,
    sellerAddress: row.seller_address,
    sellerTaxId: row.seller_tax_id,
    taxLabel: row.tax_label,
    taxRate: row.tax_rate,
    paymentInstructions: row.payment_instructions,
    onlinePayment: ctx.issuer.type === 'platform' ? onlinePaymentMode() : 'off',
    houseCompany: row.house_company_id ? { id: row.house_company_id, name: await repo.companyName(ctx.client, row.house_company_id) } : null,
    version: row.version,
  };
}

export async function getSettings(ctx: BillingCtx): Promise<BillingSettingsView> {
  return toSettingsView(ctx, await repo.getSettings(ctx.client, ctx.issuer));
}

/** The tax name and rate are what finance enters; the product never supplies one (HANDOFF 9.5). Issued bills keep theirs. */
export async function updateSettings(ctx: BillingCtx, body: BillingSettingsRequest): Promise<BillingSettingsView> {
  const row = await repo.getSettings(ctx.client, ctx.issuer, true);
  if (row.version !== body.version) throw new AppError('BILLING_SETTINGS_VERSION_CONFLICT');
  if (body.houseCompanyId !== null && body.houseCompanyId !== row.house_company_id) {
    const house = ctx.issuer.type === 'partner' ? await repo.findHouseCompany(ctx.client, ctx.issuer.id, body.houseCompanyId) : null;
    if (!house) throw new AppError('BILLING_HOUSE_COMPANY_INVALID', undefined, { fieldIssues: { houseCompanyId: [{ code: 'NOT_ALLOWED' }] } });
  }
  await repo.updateSettings(
    ctx.client,
    row.id,
    {
      number_prefix: body.numberPrefix,
      payment_terms_days: body.paymentTermsDays,
      grace_days: body.graceDays,
      seller_name: body.sellerName,
      seller_address: body.sellerAddress,
      seller_tax_id: body.sellerTaxId,
      tax_label: body.taxLabel,
      tax_rate: body.taxRate,
      payment_instructions: body.paymentInstructions,
      house_company_id: body.houseCompanyId,
    },
    ctx.actor.userId!,
  );
  await audit(ctx, AUDIT_ACTIONS.BILLING_SETTINGS_UPDATED, 'billing_settings', row.id, {
    paymentTermsDays: body.paymentTermsDays,
    graceDays: body.graceDays,
    taxLabel: body.taxLabel,
    taxRate: body.taxRate,
    previousTaxRate: row.tax_rate,
    houseCompanyId: body.houseCompanyId,
  });
  return getSettings(ctx);
}

// --------------------------------------------------------------------- renewals

/** Moves one subscription into the period that contains today, with a bill for each period begun. Safe to run twice. */
export async function renewSubscription(ctx: BillingCtx, id: string): Promise<number> {
  let sub = await repo.lockSubscription(ctx.client, id);
  const today = await repo.today(ctx.client);
  let periods = 0;
  // A stopped customer is not billed further (restartIfDue takes over when it pays).
  while (sub && sub.ended_at === null && sub.status === 'active' && sub.state !== 'suspended' && sub.current_period_end! < today) {
    const planId = sub.next_plan_id ?? sub.plan_id;
    const plan = await mustFindPlan(ctx, planId);
    const next = nextPeriod({ anchor: sub.anchor_date!, index: sub.period_index, start: sub.current_period_start!, end: sub.current_period_end! }, sub.billing_cycle, plan.billing_cycle);
    await repo.patchSubscription(ctx.client, id, { planId, nextPlanId: null, anchorDate: next.anchor, periodIndex: next.index, periodStart: next.start, periodEnd: next.end }, null);
    await issueBill(ctx, sub, planId, 'period', next);
    periods += 1;
    sub = await repo.findSubscription(ctx.client, id);
  }
  return periods;
}

export interface RenewalTotals {
  subscriptions: number;
  periods: number;
  failed: number;
}

/** The daily job. One transaction per subscription, so one failure never holds up the others. */
export async function runRenewals(pool: Pool): Promise<RenewalTotals> {
  const totals: RenewalTotals = { subscriptions: 0, periods: 0, failed: 0 };
  const client = await pool.connect();
  const begin = async () => {
    await client.query('BEGIN');
    await setSessionVars(client, { userId: null, scopeType: 'platform', companyId: null, partnerId: null, caFirmId: null });
  };
  try {
    await begin();
    const due = await repo.listDueForRenewal(client);
    await client.query('COMMIT');
    for (const id of due) {
      try {
        await begin();
        const row = await repo.findSubscription(client, id);
        const periods = row ? await renewSubscription({ client, issuer: issuerOf(row), actor: { userId: null } }, id) : 0;
        await client.query('COMMIT');
        if (periods > 0) totals.subscriptions += 1;
        totals.periods += periods;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        totals.failed += 1;
        console.error(`billing-renewals: subscription ${id} failed: ${err instanceof Error ? err.message : 'error'}`);
      }
    }
    return totals;
  } finally {
    client.release();
  }
}
