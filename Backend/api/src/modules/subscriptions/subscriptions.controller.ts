import type {
  BillingChoosePlanRequest, BillingInvoiceListQuery, BillingMarkPaidRequest, BillingSettingsRequest, BillingVoidRequest, PlanCreateRequest, PlanListQuery, PlanStatusRequest, PlanUpdateRequest,
  ClientFeeInvoicesRequest, ClientFeeListQuery, SubscriptionBulkCreateRequest, SubscriptionCandidateQuery, SubscriptionChangePlanRequest, SubscriptionCreateRequest,
  ReferralDeclineRequest, ReferralListQuery, ReferralSettingsRequest, ReferralUseCodeRequest, SubscriptionExtendTrialRequest, SubscriptionListQuery, SubscriptionVersionRequest,
} from '@books/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';

import * as customer from './billing.customer.js';
import * as fees from './billing.fees.service.js';
import * as payments from './billing.payments.js';
import * as billing from './billing.service.js';
import { PLATFORM, type BillingActor, type BillingCtx, type Subject } from './billing.types.js';
import * as plans from './plans.service.js';
import * as referrals from './referrals.service.js';
import { getEntitlements as entitlementsOf } from './subscriptions.entitlements.js';
import { AppError } from '../../common/errors.js';
import { HTTP_STATUS } from '../../common/http.js';
import { salesCtxOf } from '../sales/sales.documents.controller.js';

/** T-2201..T-2204: HTTP translation. Bodies, queries and ids are already validated by the route schemas. */
const actorOf = (request: FastifyRequest): BillingActor => ({ userId: request.auth!.userId, ip: request.ip, requestId: request.id });
const idOf = (request: FastifyRequest): string => (request.params as { id: string }).id;

/**
 * The seller's side: the platform, or a partner selling to its own clients (M43). Everything below works on the plans,
 * customers and bills of the seller the caller acts for. Any other scope is refused here, whatever keys the role holds.
 */
function sellerOf(request: FastifyRequest): BillingCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  const { scopeType, partnerId } = request.tenancy;
  if (scopeType === 'platform') return { client: request.pg, issuer: PLATFORM, actor: actorOf(request) };
  if (scopeType === 'partner' && partnerId) return { client: request.pg, issuer: { type: 'partner', id: partnerId }, actor: actorOf(request) };
  throw new AppError('TENANCY_SCOPE_FORBIDDEN');
}

/** The customer's side: always the company or partner the caller is acting in. */
function customerOf(request: FastifyRequest, type: Subject['type']): customer.CustomerCtx {
  if (!request.pg || !request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  const { scopeType, scopeId } = request.tenancy;
  if (scopeType !== type || !scopeId) throw new AppError('TENANCY_SCOPE_FORBIDDEN');
  // An accountant working in the client's books holds `settings.*` there, but what the client pays is the client's own business.
  const admittedAs = request.tenancy.via?.scopeType;
  if (type === 'company' && (admittedAs === 'ca_firm' || admittedAs === 'partner')) throw new AppError('TENANCY_SCOPE_FORBIDDEN');
  return { client: request.pg, subject: { type, id: scopeId }, actor: actorOf(request) };
}

const ok = async (reply: FastifyReply, body: unknown): Promise<void> => {
  await reply.status(HTTP_STATUS.OK).send(body);
};

export const getEntitlements = async (request: FastifyRequest, reply: FastifyReply) => {
  if (!request.pg || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  await ok(reply, await entitlementsOf(request.pg, request.tenancy));
};

// plans
export const listPlans = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await plans.listPlans(sellerOf(request), request.query as PlanListQuery));
export const getPlan = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await plans.getPlan(sellerOf(request), idOf(request)));
export const createPlan = async (request: FastifyRequest, reply: FastifyReply) => {
  await reply.status(HTTP_STATUS.CREATED).send(await plans.createPlan(sellerOf(request), request.body as PlanCreateRequest));
};
export const updatePlan = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await plans.updatePlan(sellerOf(request), idOf(request), request.body as PlanUpdateRequest));
export const setPlanStatus = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await plans.setPlanStatus(sellerOf(request), idOf(request), request.body as PlanStatusRequest));

// subscriptions
const versionOf = (request: FastifyRequest): number => (request.body as SubscriptionVersionRequest).version;
export const listSubscriptions = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await billing.listSubscriptions(sellerOf(request), request.query as SubscriptionListQuery));
export const listCandidates = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await billing.listCandidates(sellerOf(request), request.query as SubscriptionCandidateQuery));
export const getSubscription = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await billing.getSubscription(sellerOf(request), idOf(request)));
export const createSubscription = async (request: FastifyRequest, reply: FastifyReply) => {
  await reply.status(HTTP_STATUS.CREATED).send(await billing.createSubscription(sellerOf(request), request.body as SubscriptionCreateRequest));
};
export const createSubscriptions = async (request: FastifyRequest, reply: FastifyReply) => {
  await reply.status(HTTP_STATUS.CREATED).send(await billing.createSubscriptions(sellerOf(request), request.body as SubscriptionBulkCreateRequest));
};
export const changePlan = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await billing.changePlan(sellerOf(request), idOf(request), request.body as SubscriptionChangePlanRequest));
export const cancel = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await billing.cancel(sellerOf(request), idOf(request), versionOf(request)));
export const resume = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await billing.resume(sellerOf(request), idOf(request), versionOf(request)));
export const activate = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await billing.activate(sellerOf(request), idOf(request), versionOf(request)));
export const extendTrial = async (request: FastifyRequest, reply: FastifyReply) =>
  ok(reply, await billing.extendTrial(sellerOf(request), idOf(request), versionOf(request), (request.body as SubscriptionExtendTrialRequest).days));
export const end = async (request: FastifyRequest, reply: FastifyReply) => {
  await billing.end(sellerOf(request), idOf(request), versionOf(request));
  await reply.status(HTTP_STATUS.NO_CONTENT).send();
};

// bills and settings
export const listBills = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await billing.listBills(sellerOf(request), request.query as BillingInvoiceListQuery));
export const markPaid = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await billing.markPaid(sellerOf(request), idOf(request), request.body as BillingMarkPaidRequest));
export const voidBill = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await billing.voidBill(sellerOf(request), idOf(request), (request.body as BillingVoidRequest).reason));
export const getSettings = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await billing.getSettings(sellerOf(request)));
export const updateSettings = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await billing.updateSettings(sellerOf(request), request.body as BillingSettingsRequest));

// refer and earn: the platform's programme, so a partner is refused
function platformOf(request: FastifyRequest): BillingCtx {
  const ctx = sellerOf(request);
  if (ctx.issuer.type !== 'platform') throw new AppError('TENANCY_SCOPE_FORBIDDEN');
  return ctx;
}
export const getReferralSettings = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await referrals.getSettings(platformOf(request)));
export const updateReferralSettings = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await referrals.updateSettings(platformOf(request), request.body as ReferralSettingsRequest));
export const listReferrals = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await referrals.list(platformOf(request), request.query as ReferralListQuery));
export const declineReferral = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await referrals.decline(platformOf(request), idOf(request), (request.body as ReferralDeclineRequest).reason));

// a partner's fees, seen from its own company
export const listClientFees = async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await fees.listClientFees(await salesCtxOf(request), request.query as ClientFeeListQuery));
export const invoiceClientFees = async (request: FastifyRequest, reply: FastifyReply) => {
  await reply.status(HTTP_STATUS.CREATED).send(await fees.invoiceClientFees(await salesCtxOf(request), request.body as ClientFeeInvoicesRequest));
};

/** The same actions for a company (`/billing`) and a partner (`/partner/billing`). */
export function customerHandlers(type: Subject['type']) {
  return {
    overview: async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await customer.getOverview(customerOf(request, type))),
    choosePlan: async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await customer.choosePlan(customerOf(request, type), request.body as BillingChoosePlanRequest)),
    cancel: async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await customer.cancelOwn(customerOf(request, type), versionOf(request))),
    bill: async (request: FastifyRequest, reply: FastifyReply) => ok(reply, await customer.getOwnBill(customerOf(request, type), idOf(request))),
    checkout: async (request: FastifyRequest, reply: FastifyReply) => {
      const { client, subject, actor } = customerOf(request, type);
      await ok(reply, await payments.startCheckout({ client, issuer: PLATFORM, actor }, subject, idOf(request)));
    },
    referral: async (request: FastifyRequest, reply: FastifyReply) => {
      const { client, subject, actor } = customerOf(request, type);
      await ok(reply, await referrals.getOverview({ client, issuer: PLATFORM, actor }, subject));
    },
    useReferralCode: async (request: FastifyRequest, reply: FastifyReply) => {
      const { client, subject, actor } = customerOf(request, type);
      await ok(reply, await referrals.useCode({ client, issuer: PLATFORM, actor }, subject, (request.body as ReferralUseCodeRequest).code));
    },
  };
}
