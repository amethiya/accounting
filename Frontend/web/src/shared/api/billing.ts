import { billingCheckoutResponse, billingOverview, clientFeeInvoicesResponse, clientFeeListResponse, entitlementsView, referralOverview } from '@books/shared';
import type { BillingOverview, ClientFeeInvoicesRequest, ClientFeeListQuery, ClientFeeListResponse, EntitlementsView, ReferralOverview } from '@books/shared';

import { apiFetch } from './client.js';

/** T-2202, T-2203: what the acting company or firm may use, and the company's own plan and bills. */
export async function getEntitlements(signal?: AbortSignal): Promise<EntitlementsView> {
  return entitlementsView.parse(await apiFetch<unknown>('/me/entitlements', { signal }));
}
export async function getBilling(signal?: AbortSignal): Promise<BillingOverview> {
  return billingOverview.parse(await apiFetch<unknown>('/billing/overview', { signal }));
}
export async function choosePlan(version: number, planId: string): Promise<BillingOverview> {
  return billingOverview.parse(await apiFetch<unknown>('/billing/choose-plan', { method: 'POST', body: { version, planId } }));
}
export async function cancelPlan(version: number): Promise<BillingOverview> {
  return billingOverview.parse(await apiFetch<unknown>('/billing/cancel', { method: 'POST', body: { version } }));
}
/** The address of the payment page for one unpaid bill. */
export async function payBill(id: string): Promise<string> {
  return billingCheckoutResponse.parse(await apiFetch<unknown>(`/billing/invoices/${id}/checkout`, { method: 'POST', body: {} })).checkoutUrl;
}

/** Refer and earn: this company's code, its money off, and who joined with the code. */
export async function getReferral(signal?: AbortSignal): Promise<ReferralOverview> {
  return referralOverview.parse(await apiFetch<unknown>('/billing/referral', { signal }));
}
export async function applyReferralCode(code: string): Promise<ReferralOverview> {
  return referralOverview.parse(await apiFetch<unknown>('/billing/referral/use-code', { method: 'POST', body: { code } }));
}

/** M43: a partner's bills to its clients, seen from the partner's own company, and the draft sales invoices made from them. */
export async function listClientFees(query: ClientFeeListQuery, signal?: AbortSignal): Promise<ClientFeeListResponse> {
  return clientFeeListResponse.parse(await apiFetch<unknown>(`/billing/client-fees?status=${query.status}&page=${query.page}&pageSize=${query.pageSize}`, { signal }));
}
export async function invoiceClientFees(body: ClientFeeInvoicesRequest): Promise<number> {
  return clientFeeInvoicesResponse.parse(await apiFetch<unknown>('/billing/client-fees/invoices', { method: 'POST', body })).created;
}

export const billingKeys = {
  entitlements: (actingKey: string) => ['entitlements', actingKey] as const,
  overview: (companyKey: string) => ['billing', companyKey] as const,
  referral: (companyKey: string) => ['billing', companyKey, 'referral'] as const,
};
