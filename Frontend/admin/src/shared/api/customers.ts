import { adminBusinessList, adminFirmDetail, adminFirmList, adminHome, adminUsageView, adminUser, adminUserList } from '@books/shared';
import type {
  AdminBusinessList, AdminFirmDetail, AdminFirmList, AdminHome, AdminUsageQuery, AdminUsageView, AdminUser, AdminUserAction, AdminUserKind, AdminUserList, AdminUserState, FirmHealth, PartnerStatus,
} from '@books/shared';

import { apiFetch } from './client.js';

/** M46: the platform's customers, people, money and use. */
export interface CustomerPage {
  page: number;
  pageSize: number;
  search?: string | undefined;
  sort?: string | undefined;
}
export type FirmFilters = CustomerPage & { health?: FirmHealth | undefined };
export type BusinessFilters = CustomerPage & { firmId?: string | undefined; status?: PartnerStatus | undefined };
export type UserFilters = CustomerPage & { firmId?: string | undefined; kind?: AdminUserKind | undefined; state?: AdminUserState | undefined };

function get(path: string, params: object, signal?: AbortSignal): Promise<unknown> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value));
  const text = query.toString();
  return apiFetch<unknown>(text ? `${path}?${text}` : path, signal ? { signal } : {});
}

export async function getAdminHome(signal?: AbortSignal): Promise<AdminHome> {
  return adminHome.parse(await get('/admin/home', {}, signal));
}
export async function listFirms(filters: FirmFilters, signal?: AbortSignal): Promise<AdminFirmList> {
  return adminFirmList.parse(await get('/admin/firms', filters, signal));
}
export async function getFirm(id: string, signal?: AbortSignal): Promise<AdminFirmDetail> {
  return adminFirmDetail.parse(await get(`/admin/firms/${id}`, {}, signal));
}
export async function setFirmStatus(id: string, status: 'active' | 'suspended'): Promise<void> {
  await apiFetch<unknown>(`/ca-firms/${id}`, { method: 'PATCH', body: { status } });
}
export async function listBusinesses(filters: BusinessFilters, signal?: AbortSignal): Promise<AdminBusinessList> {
  return adminBusinessList.parse(await get('/admin/businesses', filters, signal));
}
export async function listAllUsers(filters: UserFilters, signal?: AbortSignal): Promise<AdminUserList> {
  return adminUserList.parse(await get('/admin/users', filters, signal));
}
export async function actOnUser(id: string, action: AdminUserAction): Promise<AdminUser> {
  return adminUser.parse(await apiFetch<unknown>(`/admin/users/${id}/${action}`, { method: 'POST' }));
}
export async function getUsage(query: AdminUsageQuery, signal?: AbortSignal): Promise<AdminUsageView> {
  return adminUsageView.parse(await get('/admin/usage', query, signal));
}
