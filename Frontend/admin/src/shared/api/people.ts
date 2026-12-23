import { assignableRoleList, invitation, invitationList, memberList } from '@books/shared';
import type { AssignableRole, CreateInvitationBody, Invitation, Member } from '@books/shared';

import { apiFetch } from './client.js';

/** The people of one team: a partner firm's (M44) or the platform's own staff (M45). A team is the API path its routes hang from. */
export const PLATFORM_TEAM = '/platform';
export const partnerTeam = (partnerId: string): string => `/partners/${partnerId}`;

const withSignal = (signal?: AbortSignal) => (signal ? { signal } : {});

/** A team is small: one page of 100 covers it. */
export async function listMembers(team: string, signal?: AbortSignal): Promise<Member[]> {
  return memberList.parse(await apiFetch<unknown>(`${team}/members?status=all&pageSize=100`, withSignal(signal))).data;
}

export async function listInvitations(team: string, signal?: AbortSignal): Promise<Invitation[]> {
  return invitationList.parse(await apiFetch<unknown>(`${team}/invitations?status=pending&pageSize=100`, withSignal(signal))).data;
}

export async function listAssignableRoles(team: string, signal?: AbortSignal): Promise<AssignableRole[]> {
  return assignableRoleList.parse(await apiFetch<unknown>(`${team}/assignable-roles`, withSignal(signal)));
}

export async function inviteMember(team: string, body: CreateInvitationBody): Promise<Invitation> {
  return invitation.parse(await apiFetch<unknown>(`${team}/invitations`, { method: 'POST', body }));
}

export async function resendInvitation(team: string, invitationId: string): Promise<void> {
  await apiFetch<unknown>(`${team}/invitations/${invitationId}/resend`, { method: 'POST' });
}

export async function revokeInvitation(team: string, invitationId: string): Promise<void> {
  await apiFetch<unknown>(`${team}/invitations/${invitationId}/revoke`, { method: 'POST' });
}

export async function setMemberRoles(team: string, userId: string, roleIds: string[]): Promise<void> {
  await apiFetch<unknown>(`${team}/members/${userId}/roles`, { method: 'PUT', body: { roleIds } });
}

export async function deactivateMember(team: string, userId: string): Promise<void> {
  await apiFetch<unknown>(`${team}/members/${userId}/deactivate`, { method: 'POST' });
}

/** With no roles given, the server restores the ones held before. */
export async function reactivateMember(team: string, userId: string): Promise<void> {
  await apiFetch<unknown>(`${team}/members/${userId}/reactivate`, { method: 'POST', body: {} });
}
