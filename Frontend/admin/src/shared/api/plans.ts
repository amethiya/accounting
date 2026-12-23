import {
  billingCheckoutResponse,
  billingInvoiceListResponse,
  billingInvoiceView,
  billingOverview,
  billingSettingsView,
  planListResponse,
  planView,
  referralListResponse,
  referralOverview,
  referralSettingsView,
  referralView,
  subscriptionBulkCreateResponse,
  subscriptionCandidateResponse,
  subscriptionDetail,
  subscriptionListResponse,
} from '@books/shared';
import type {
  BillingInvoiceListResponse,
  BillingInvoiceView,
  BillingMarkPaidRequest,
  BillingOverview,
  BillingSettingsRequest,
  BillingSettingsView,
  PlanAudience,
  PlanCreateRequest,
  PlanUpdateRequest,
  PlanView,
  ReferralListResponse,
  ReferralOverview,
  ReferralSettingsRequest,
  ReferralSettingsView,
  ReferralStatus,
  ReferralView,
  SubscriptionBulkCreateRequest,
  SubscriptionCandidateResponse,
  SubscriptionChangePlanRequest,
  SubscriptionCreateRequest,
  SubscriptionDetail,
  SubscriptionListResponse,
  SubscriptionState,
  SubscriptionSubject,
} from '@books/shared';

import { apiFetch } from './client.js';

/** T-2201..T-2204: plans, customers' subscriptions, bills and billing settings. */
const get = (path: string, signal?: AbortSignal) => apiFetch<unknown>(path, signal ? { signal } : {});
const post = (path: string, body: unknown = {}) => apiFetch<unknown>(path, { method: 'POST', body });

function queryOf(params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value));
  return query.toString();
}

export async function listPlans(signal?: AbortSignal): Promise<PlanView[]> {
  return planListResponse.parse(await get('/admin/plans', signal)).items;
}
export async function getPlan(id: string, signal?: AbortSignal): Promise<PlanView> {
  return planView.parse(await get(`/admin/plans/${id}`, signal));
}
export async function createPlan(body: PlanCreateRequest): Promise<PlanView> {
  return planView.parse(await post('/admin/plans', body));
}
export async function updatePlan(id: string, body: PlanUpdateRequest): Promise<PlanView> {
  return planView.parse(await apiFetch<unknown>(`/admin/plans/${id}`, { method: 'PUT', body }));
}
export async function setPlanStatus(id: string, version: number, status: 'active' | 'archived'): Promise<PlanView> {
  return planView.parse(await post(`/admin/plans/${id}/status`, { version, status }));
}

export interface PageParams {
  page: number;
  pageSize: number;
  search?: string;
  sort?: string;
}
export async function listSubscriptions(params: PageParams & { state?: SubscriptionState }, signal?: AbortSignal): Promise<SubscriptionListResponse> {
  return subscriptionListResponse.parse(await get(`/admin/subscriptions?${queryOf({ ...params })}`, signal));
}
export async function listPlanCandidates(subjectType: PlanAudience, search: string, signal?: AbortSignal): Promise<SubscriptionSubject[]> {
  return subscriptionCandidateResponse.parse(await get(`/admin/subscriptions/candidates?${queryOf({ subjectType, search })}`, signal)).items;
}
/** A partner's clients without a plan, up to 100 at a time, with how many there are in all. */
export async function listClientsWithoutPlan(search: string, signal?: AbortSignal): Promise<SubscriptionCandidateResponse> {
  return subscriptionCandidateResponse.parse(await get(`/admin/subscriptions/candidates?${queryOf({ subjectType: 'company', search, limit: 100 })}`, signal));
}
export async function givePlanToClients(body: SubscriptionBulkCreateRequest): Promise<number> {
  return subscriptionBulkCreateResponse.parse(await post('/admin/subscriptions/bulk', body)).created;
}
export async function getSubscription(id: string, signal?: AbortSignal): Promise<SubscriptionDetail> {
  return subscriptionDetail.parse(await get(`/admin/subscriptions/${id}`, signal));
}
export async function createSubscription(body: SubscriptionCreateRequest): Promise<SubscriptionDetail> {
  return subscriptionDetail.parse(await post('/admin/subscriptions', body));
}
export async function changeSubscriptionPlan(id: string, body: SubscriptionChangePlanRequest): Promise<SubscriptionDetail> {
  return subscriptionDetail.parse(await post(`/admin/subscriptions/${id}/change-plan`, body));
}
export async function runSubscriptionAction(id: string, action: 'cancel' | 'resume' | 'activate', version: number): Promise<SubscriptionDetail> {
  return subscriptionDetail.parse(await post(`/admin/subscriptions/${id}/${action}`, { version }));
}
export async function extendSubscriptionTrial(id: string, version: number, days: number): Promise<SubscriptionDetail> {
  return subscriptionDetail.parse(await post(`/admin/subscriptions/${id}/extend-trial`, { version, days }));
}
export async function endSubscription(id: string, version: number): Promise<void> {
  await post(`/admin/subscriptions/${id}/end`, { version });
}

export type BillFilter = 'open' | 'overdue' | 'paid' | 'void';
export async function listBills(params: PageParams & { status?: BillFilter }, signal?: AbortSignal): Promise<BillingInvoiceListResponse> {
  return billingInvoiceListResponse.parse(await get(`/admin/billing/invoices?${queryOf({ ...params })}`, signal));
}
export async function markBillPaid(id: string, body: BillingMarkPaidRequest): Promise<BillingInvoiceView> {
  return billingInvoiceView.parse(await post(`/admin/billing/invoices/${id}/mark-paid`, body));
}
export async function voidBill(id: string, reason: string): Promise<BillingInvoiceView> {
  return billingInvoiceView.parse(await post(`/admin/billing/invoices/${id}/void`, { reason }));
}

export async function getBillingSettings(signal?: AbortSignal): Promise<BillingSettingsView> {
  return billingSettingsView.parse(await get('/admin/billing/settings', signal));
}
export async function saveBillingSettings(body: BillingSettingsRequest): Promise<BillingSettingsView> {
  return billingSettingsView.parse(await apiFetch<unknown>('/admin/billing/settings', { method: 'PUT', body }));
}

/** Refer and earn, for platform staff: the rules, and every referral. */
export async function getReferralSettings(signal?: AbortSignal): Promise<ReferralSettingsView> {
  return referralSettingsView.parse(await get('/admin/referrals/settings', signal));
}
export async function saveReferralSettings(body: ReferralSettingsRequest): Promise<ReferralSettingsView> {
  return referralSettingsView.parse(await apiFetch<unknown>('/admin/referrals/settings', { method: 'PUT', body }));
}
export async function listReferrals(params: PageParams & { status?: ReferralStatus }, signal?: AbortSignal): Promise<ReferralListResponse> {
  return referralListResponse.parse(await get(`/admin/referrals?${queryOf({ ...params })}`, signal));
}
export async function declineReferral(id: string, reason: string): Promise<ReferralView> {
  return referralView.parse(await post(`/admin/referrals/${id}/decline`, { reason }));
}
/** The partner's own code, money off and who joined with the code. */
export async function getMyReferral(signal?: AbortSignal): Promise<ReferralOverview> {
  return referralOverview.parse(await get('/partner/billing/referral', signal));
}
export async function applyMyReferralCode(code: string): Promise<ReferralOverview> {
  return referralOverview.parse(await post('/partner/billing/referral/use-code', { code }));
}

/** The partner's own plan: what it pays the platform. */
export async function getMyBilling(signal?: AbortSignal): Promise<BillingOverview> {
  return billingOverview.parse(await get('/partner/billing/overview', signal));
}
export async function chooseMyPlan(version: number, planId: string): Promise<BillingOverview> {
  return billingOverview.parse(await post('/partner/billing/choose-plan', { version, planId }));
}
export async function cancelMyPlan(version: number): Promise<BillingOverview> {
  return billingOverview.parse(await post('/partner/billing/cancel', { version }));
}
export async function payMyBill(id: string): Promise<string> {
  return billingCheckoutResponse.parse(await post(`/partner/billing/invoices/${id}/checkout`)).checkoutUrl;
}
