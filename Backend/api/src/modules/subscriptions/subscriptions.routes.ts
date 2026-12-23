import {
  billingCheckoutResponse, billingChoosePlanRequest, billingIdParams, billingInvoiceListQuery, billingInvoiceListResponse, billingInvoiceView, billingMarkPaidRequest, billingOverview, billingSettingsRequest,
  billingSettingsView, billingVoidRequest, clientFeeInvoicesRequest, clientFeeInvoicesResponse, clientFeeListQuery, clientFeeListResponse, entitlementsView, planCreateRequest, planListQuery, planListResponse, planStatusRequest, planUpdateRequest, planView, referralDeclineRequest, referralListQuery, referralListResponse, referralOverview, referralSettingsRequest, referralSettingsView, referralUseCodeRequest, referralView, subscriptionBulkCreateRequest, subscriptionBulkCreateResponse, subscriptionCandidateQuery,
  subscriptionCandidateResponse, subscriptionChangePlanRequest, subscriptionCreateRequest, subscriptionDetail, subscriptionExtendTrialRequest, subscriptionListQuery, subscriptionListResponse,
  subscriptionVersionRequest,
} from '@books/shared';
import { z } from 'zod';

import * as c from './subscriptions.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * T-2201..T-2204 (M26). Keys: seeing = `plans.view`; prices and plans = `plans.create` (finance); giving a customer a plan = `plans.edit`
 * (also platform admin, without prices), a partner has all of them for its own clients (M43); recording or cancelling a bill's payment = `plans.approve`; archiving = `plans.delete`.
 */
export const subscriptionsRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['plans'];
  const params = billingIdParams;

  app.get('/me/entitlements', { config: { selfService: true }, schema: { tags, summary: 'What the plan of the acting company, firm or partner allows', response: { 200: entitlementsView } } }, c.getEntitlements);

  // ---- plans
  const view = { requiredPermission: 'plans.view' } as const;
  const price = { requiredPermission: 'plans.create' } as const;
  const assign = { requiredPermission: 'plans.edit' } as const;
  const money = { requiredPermission: 'plans.approve' } as const;
  app.get('/admin/plans', { config: view, schema: { tags, summary: 'List plans', querystring: planListQuery, response: { 200: planListResponse } } }, c.listPlans);
  app.get('/admin/plans/:id', { config: view, schema: { tags, summary: 'Plan detail', params, response: { 200: planView } } }, c.getPlan);
  app.post('/admin/plans', { config: price, schema: { tags, summary: 'Create a draft plan', body: planCreateRequest, response: { 201: planView } } }, c.createPlan);
  app.put('/admin/plans/:id', { config: price, schema: { tags, summary: 'Change a plan', params, body: planUpdateRequest, response: { 200: planView } } }, c.updatePlan);
  app.post('/admin/plans/:id/status', { config: { requiredPermission: 'plans.delete' }, schema: { tags, summary: 'Publish, archive or restore a plan', params, body: planStatusRequest, response: { 200: planView } } }, c.setPlanStatus);

  // ---- subscriptions
  const one = { 200: subscriptionDetail };
  app.get('/admin/subscriptions', { config: view, schema: { tags, summary: 'Customers and their plans', querystring: subscriptionListQuery, response: { 200: subscriptionListResponse } } }, c.listSubscriptions);
  app.get('/admin/subscriptions/candidates', { config: assign, schema: { tags, summary: 'Customers without a plan', querystring: subscriptionCandidateQuery, response: { 200: subscriptionCandidateResponse } } }, c.listCandidates);
  app.get('/admin/subscriptions/:id', { config: view, schema: { tags, summary: 'Subscription detail', params, response: one } }, c.getSubscription);
  app.post('/admin/subscriptions', { config: assign, schema: { tags, summary: 'Give a customer a plan', body: subscriptionCreateRequest, response: { 201: subscriptionDetail } } }, c.createSubscription);
  app.post('/admin/subscriptions/bulk', { config: assign, schema: { tags, summary: 'Give many client companies the same plan', body: subscriptionBulkCreateRequest, response: { 201: subscriptionBulkCreateResponse } } }, c.createSubscriptions);
  app.post('/admin/subscriptions/:id/change-plan', { config: assign, schema: { tags, summary: 'Change the plan now or at renewal', params, body: subscriptionChangePlanRequest, response: one } }, c.changePlan);
  app.post('/admin/subscriptions/:id/cancel', { config: assign, schema: { tags, summary: 'Stop at the end of the period', params, body: subscriptionVersionRequest, response: one } }, c.cancel);
  app.post('/admin/subscriptions/:id/resume', { config: assign, schema: { tags, summary: 'Take a cancellation back', params, body: subscriptionVersionRequest, response: one } }, c.resume);
  app.post('/admin/subscriptions/:id/activate', { config: assign, schema: { tags, summary: 'Start paid time today and issue a bill', params, body: subscriptionVersionRequest, response: one } }, c.activate);
  app.post('/admin/subscriptions/:id/extend-trial', { config: assign, schema: { tags, summary: 'Give more trial days', params, body: subscriptionExtendTrialRequest, response: one } }, c.extendTrial);
  app.post('/admin/subscriptions/:id/end', { config: assign, schema: { tags, summary: 'Take the plan away', params, body: subscriptionVersionRequest, response: { 204: z.null() } } }, c.end);

  // ---- bills and settings
  app.get('/admin/billing/invoices', { config: view, schema: { tags, summary: 'List bills', querystring: billingInvoiceListQuery, response: { 200: billingInvoiceListResponse } } }, c.listBills);
  app.post('/admin/billing/invoices/:id/mark-paid', { config: money, schema: { tags, summary: 'Record a payment received outside the app', params, body: billingMarkPaidRequest, response: { 200: billingInvoiceView } } }, c.markPaid);
  app.post('/admin/billing/invoices/:id/void', { config: money, schema: { tags, summary: 'Cancel an unpaid bill', params, body: billingVoidRequest, response: { 200: billingInvoiceView } } }, c.voidBill);
  app.get('/admin/billing/settings', { config: view, schema: { tags, summary: 'Seller details, tax and payment terms', response: { 200: billingSettingsView } } }, c.getSettings);
  app.put('/admin/billing/settings', { config: money, schema: { tags, summary: 'Change billing settings', body: billingSettingsRequest, response: { 200: billingSettingsView } } }, c.updateSettings);

  // ---- refer and earn, platform only
  app.get('/admin/referrals', { config: view, schema: { tags, summary: 'Who brought in whom', querystring: referralListQuery, response: { 200: referralListResponse } } }, c.listReferrals);
  app.post('/admin/referrals/:id/decline', { config: money, schema: { tags, summary: 'Refuse the reward for a referral', params, body: referralDeclineRequest, response: { 200: referralView } } }, c.declineReferral);
  app.get('/admin/referrals/settings', { config: view, schema: { tags, summary: 'Refer and earn rules', response: { 200: referralSettingsView } } }, c.getReferralSettings);
  app.put('/admin/referrals/settings', { config: money, schema: { tags, summary: 'Change the refer and earn rules', body: referralSettingsRequest, response: { 200: referralSettingsView } } }, c.updateReferralSettings);

  // ---- a partner's own company (M43): the GST invoices for what it billed its clients. Sales keys, because they are sales invoices.
  app.get('/billing/client-fees', { config: { requiredPermission: 'sales.view' }, schema: { tags, summary: 'Bills to clients, with or without a GST invoice', querystring: clientFeeListQuery, response: { 200: clientFeeListResponse } } }, c.listClientFees);
  app.post('/billing/client-fees/invoices', { config: { requiredPermission: 'sales.create' }, schema: { tags, summary: 'Make draft sales invoices for bills', body: clientFeeInvoicesRequest, response: { 201: clientFeeInvoicesResponse } } }, c.invoiceClientFees);

  // ---- the customer's own plan and bills
  for (const [base, type, read, write] of [
    ['/billing', 'company', 'settings.view', 'settings.edit'],
    ['/partner/billing', 'partner', 'plans.view', 'plans.edit'],
  ] as const) {
    const h = c.customerHandlers(type);
    const seeing = { requiredPermission: read };
    const changing = { requiredPermission: write };
    app.get(`${base}/overview`, { config: seeing, schema: { tags, summary: 'My plan, usage, bills and other plans', response: { 200: billingOverview } } }, h.overview);
    app.post(`${base}/choose-plan`, { config: changing, schema: { tags, summary: 'Pick a plan', body: billingChoosePlanRequest, response: { 200: billingOverview } } }, h.choosePlan);
    app.post(`${base}/cancel`, { config: changing, schema: { tags, summary: 'Cancel at the end of the period', body: subscriptionVersionRequest, response: { 200: billingOverview } } }, h.cancel);
    app.get(`${base}/invoices/:id`, { config: seeing, schema: { tags, summary: 'One of my bills', params, response: { 200: billingInvoiceView } } }, h.bill);
    app.post(`${base}/invoices/:id/checkout`, { config: changing, schema: { tags, summary: 'Pay a bill online', params, response: { 200: billingCheckoutResponse } } }, h.checkout);
    app.get(`${base}/referral`, { config: seeing, schema: { tags, summary: 'My referral code, who joined and my money off', response: { 200: referralOverview } } }, h.referral);
    app.post(`${base}/referral/use-code`, { config: changing, schema: { tags, summary: 'Use the code of the customer who recommended us', body: referralUseCodeRequest, response: { 200: referralOverview } } }, h.useReferralCode);
  }
};
