import { billingCheckoutResponse, billingOverview, entitlementsView } from '@books/shared';
import type { BillingOverview, EntitlementsView } from '@books/shared';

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

export const billingKeys = {
  entitlements: (actingKey: string) => ['entitlements', actingKey] as const,
  overview: (companyKey: string) => ['billing', companyKey] as const,
};
