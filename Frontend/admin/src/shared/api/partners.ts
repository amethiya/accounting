import {
  assignableRoleList,
  bulkClientsResult,
  invitation,
  invitationList,
  memberList,
  onboardPartnerResult,
  partnerClientRoles,
  partnerDetail,
  partnerSlugCheck,
  partnerSummaryList,
} from '@books/shared';
import type {
  AssignableRole,
  BulkClientsBody,
  BulkClientsResult,
  CreateInvitationBody,
  Invitation,
  Member,
  OnboardPartnerBody,
  OnboardPartnerResult,
  PartnerClientRoles,
  PartnerDetail,
  PartnerSlugCheck,
  PartnerStatus,
  PartnerSummaryList,
} from '@books/shared';

import { apiFetch } from './client.js';

/** Partner firms (M44): the admin list and page, onboarding, a partner's people, and adding clients in bulk. */
const withSignal = (signal?: AbortSignal) => (signal ? { signal } : {});

export async function listPartners(params: { page: number; pageSize: number; search: string }, signal?: AbortSignal): Promise<PartnerSummaryList> {
  const query = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize), sort: 'name:asc' });
  if (params.search.trim() !== '') query.set('search', params.search.trim());
  return partnerSummaryList.parse(await apiFetch<unknown>(`/admin/partners?${query.toString()}`, withSignal(signal)));
}

export async function getPartner(id: string, signal?: AbortSignal): Promise<PartnerDetail> {
  return partnerDetail.parse(await apiFetch<unknown>(`/admin/partners/${id}`, withSignal(signal)));
}

export async function checkPartnerSlug(slug: string, signal?: AbortSignal): Promise<PartnerSlugCheck> {
  return partnerSlugCheck.parse(await apiFetch<unknown>(`/admin/partners/slug-check?slug=${encodeURIComponent(slug)}`, withSignal(signal)));
}

export async function onboardPartner(body: OnboardPartnerBody): Promise<OnboardPartnerResult> {
  return onboardPartnerResult.parse(await apiFetch<unknown>('/admin/partners/onboard', { method: 'POST', body }));
}

export async function updatePartner(id: string, body: { name?: string; status?: PartnerStatus }): Promise<void> {
  await apiFetch<unknown>(`/partners/${id}`, { method: 'PATCH', body });
}

// ---------------------------------------------------------------- people

/** A partner's own team is small: one page of 100 covers it. */
export async function listPartnerMembers(partnerId: string, signal?: AbortSignal): Promise<Member[]> {
  return memberList.parse(await apiFetch<unknown>(`/partners/${partnerId}/members?status=all&pageSize=100`, withSignal(signal))).data;
}

export async function listPartnerInvitations(partnerId: string, signal?: AbortSignal): Promise<Invitation[]> {
  return invitationList.parse(await apiFetch<unknown>(`/partners/${partnerId}/invitations?status=pending&pageSize=100`, withSignal(signal))).data;
}

export async function listPartnerRoles(partnerId: string, signal?: AbortSignal): Promise<AssignableRole[]> {
  return assignableRoleList.parse(await apiFetch<unknown>(`/partners/${partnerId}/assignable-roles`, withSignal(signal)));
}

/** M48: built-in roles and whether the partner offers them to its client companies. */
export async function getPartnerClientRoles(partnerId: string, signal?: AbortSignal): Promise<PartnerClientRoles> {
  return partnerClientRoles.parse(await apiFetch<unknown>(`/partners/${partnerId}/client-roles`, withSignal(signal)));
}

export async function setPartnerClientRoles(partnerId: string, blockedRoleIds: string[]): Promise<PartnerClientRoles> {
  return partnerClientRoles.parse(await apiFetch<unknown>(`/partners/${partnerId}/client-roles`, { method: 'PUT', body: { blockedRoleIds } }));
}

export async function invitePartnerMember(partnerId: string, body: CreateInvitationBody): Promise<Invitation> {
  return invitation.parse(await apiFetch<unknown>(`/partners/${partnerId}/invitations`, { method: 'POST', body }));
}

export async function resendPartnerInvitation(partnerId: string, invitationId: string): Promise<void> {
  await apiFetch<unknown>(`/partners/${partnerId}/invitations/${invitationId}/resend`, { method: 'POST' });
}

export async function revokePartnerInvitation(partnerId: string, invitationId: string): Promise<void> {
  await apiFetch<unknown>(`/partners/${partnerId}/invitations/${invitationId}/revoke`, { method: 'POST' });
}

export async function setPartnerMemberRoles(partnerId: string, userId: string, roleIds: string[]): Promise<void> {
  await apiFetch<unknown>(`/partners/${partnerId}/members/${userId}/roles`, { method: 'PUT', body: { roleIds } });
}

export async function deactivatePartnerMember(partnerId: string, userId: string): Promise<void> {
  await apiFetch<unknown>(`/partners/${partnerId}/members/${userId}/deactivate`, { method: 'POST' });
}

/** With no roles given, the server restores the ones held before. */
export async function reactivatePartnerMember(partnerId: string, userId: string): Promise<void> {
  await apiFetch<unknown>(`/partners/${partnerId}/members/${userId}/reactivate`, { method: 'POST', body: {} });
}

// --------------------------------------------------------------- clients

export async function bulkAddClients(firmId: string, body: BulkClientsBody): Promise<BulkClientsResult> {
  return bulkClientsResult.parse(await apiFetch<unknown>(`/ca-firms/${firmId}/clients/bulk`, { method: 'POST', body }));
}
