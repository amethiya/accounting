import type { BillingChoosePlanRequest, BillingInvoiceView, BillingOverview, PlanOffer } from '@books/shared';

import { onlinePaymentMode } from './billing.gateway.js';
import * as repo from './billing.repository.js';
import type { SubscriptionRow } from './billing.repository.js';
import { cancelLocked, isFreePlan, issueBill, lockSubscription, resumeLocked, sellablePlan, startPaidTime, switchPlan, toBillView, toDetail, voidOpenActivation } from './billing.service.js';
import type { BillingActor, BillingCtx, Issuer, Subject } from './billing.types.js';
import * as plansRepo from './plans.repository.js';
import { toPlanView } from './plans.service.js';
import { asPlatform } from './subscriptions.scope.js';
import { AppError } from '../../common/errors.js';

/**
 * T-2203: what a customer (a company, or a partner) may do with its own subscription. The first plan always comes from the
 * seller (Q-PLAN-12). Each function finds the subscription from the caller's own scope, never from an id in the request.
 */
export interface CustomerCtx {
  client: BillingCtx['client'];
  subject: Subject;
  actor: BillingActor;
}

function sellerCtx(ctx: CustomerCtx, row: SubscriptionRow): BillingCtx {
  const issuer: Issuer = row.issuer_type === 'partner' && row.issuer_id ? { type: 'partner', id: row.issuer_id } : { type: 'platform', id: null };
  return { client: ctx.client, issuer, actor: ctx.actor };
}

async function offersFor(seller: BillingCtx, subject: Subject): Promise<PlanOffer[]> {
  const rows = await plansRepo.list(seller.client, seller.issuer, { status: 'active', audience: subject.type, publicOnly: true });
  return rows.map(toPlanView).map(({ id, name, description, billingCycle, basePrice, pricePerClient, currency, features, limits }) => ({
    id, name, description, billingCycle, basePrice, pricePerClient, currency, features, limits,
  }));
}

/** The customer has time it paid for. A free plan has none, so an upgrade from it starts as soon as it is paid. */
async function paidTimeRuns(seller: BillingCtx, sub: SubscriptionRow): Promise<boolean> {
  return sub.current_period_end !== null && sub.state !== 'ended' && !(await isFreePlan(seller, sub.plan_id));
}

async function load(ctx: CustomerCtx): Promise<BillingOverview> {
  const row = await repo.findLiveBySubject(ctx.client, ctx.subject);
  if (!row) {
    // Covered by the partner's own plan: say who to ask, not what the partner pays.
    const partner = ctx.subject.type === 'company' ? await repo.partnerNameOfCompany(ctx.client, ctx.subject.id) : null;
    const covered = partner ? await repo.findLiveBySubject(ctx.client, { type: 'partner', id: partner.id }) : null;
    return { subscription: null, managedByPartner: covered && partner ? partner.name : null, offers: [], pickStarts: 'payment', paymentInstructions: null, onlinePayment: 'off' };
  }
  const seller = sellerCtx(ctx, row);
  const settings = await repo.getSettings(ctx.client, seller.issuer);
  const partner = row.issuer_type === 'partner' ? await repo.partnerNameOfCompany(ctx.client, ctx.subject.id) : null;
  return {
    subscription: await toDetail(seller, row),
    managedByPartner: partner?.name ?? null,
    offers: await offersFor(seller, ctx.subject),
    pickStarts: (await paidTimeRuns(seller, row)) ? 'renewal' : 'payment',
    paymentInstructions: settings.payment_instructions,
    onlinePayment: row.issuer_type === 'platform' ? onlinePaymentMode() : 'off',
  };
}

export function getOverview(ctx: CustomerCtx): Promise<BillingOverview> {
  return asPlatform(ctx.client, () => load(ctx));
}

/** Finds and locks the caller's own live subscription. */
async function own(ctx: CustomerCtx, version: number): Promise<{ seller: BillingCtx; sub: SubscriptionRow }> {
  const row = await repo.findLiveBySubject(ctx.client, ctx.subject);
  if (!row) throw new AppError('SUBSCRIPTION_NOT_FOUND');
  const seller = sellerCtx(ctx, row);
  return { seller, sub: await lockSubscription(seller, row.id, version) };
}

/**
 * - On a trial, or after it or a cancelled period ran out: a bill is issued, and the plan starts the day it is paid.
 *   Nothing to pay means it starts at once.
 * - From a free plan: the same, because no paid time is lost (Q-PLAN-14).
 * - While paid time runs: the plan changes at the next renewal (Q-PLAN-14). A cancelled subscription is resumed first.
 */
export function choosePlan(ctx: CustomerCtx, body: BillingChoosePlanRequest): Promise<BillingOverview> {
  return asPlatform(ctx.client, async () => {
    const { seller, sub } = await own(ctx, body.version);
    // Picking the plan it already has is fine even when that plan is no longer sold.
    const keeps = body.planId === sub.plan_id && sub.status === 'active';
    if (!keeps) {
      const plan = await sellablePlan(seller, body.planId, ctx.subject.type);
      if (!plan.is_public && plan.id !== sub.plan_id) throw new AppError('PLAN_NOT_AVAILABLE');
    }
    if (sub.status === 'cancelled' && sub.state === 'suspended') throw new AppError('SUBSCRIPTION_STATE_INVALID', { state: sub.state });

    if ((await paidTimeRuns(seller, sub)) || (keeps && sub.current_period_end !== null)) {
      if (sub.state === 'cancelled') await resumeLocked(seller, sub);
      // Keeping a free plan withdraws the bill of an upgrade that was asked for and not paid.
      await voidOpenActivation(seller, sub.id, 'Replaced');
      await switchPlan(seller, sub, body.planId, 'renewal');
      return load(ctx);
    }
    await voidOpenActivation(seller, sub.id, 'Replaced');
    const bill = await issueBill(seller, sub, body.planId, 'activation', null);
    if (!bill) await startPaidTime(seller, sub, body.planId);
    return load(ctx);
  });
}

export function cancelOwn(ctx: CustomerCtx, version: number): Promise<BillingOverview> {
  return asPlatform(ctx.client, async () => {
    const { seller, sub } = await own(ctx, version);
    await cancelLocked(seller, sub);
    return load(ctx);
  });
}

export function getOwnBill(ctx: CustomerCtx, id: string): Promise<BillingInvoiceView> {
  return asPlatform(ctx.client, async () => {
    const bill = await repo.findBill(ctx.client, id);
    if (!bill || bill.subject_type !== ctx.subject.type || bill.subject_id !== ctx.subject.id) throw new AppError('BILLING_INVOICE_NOT_FOUND');
    return toBillView(bill);
  });
}
