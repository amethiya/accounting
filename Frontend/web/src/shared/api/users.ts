import {
  assignableRoleList,
  caFirmMemberList,
  invitation,
  invitationList,
  lookupInvitationResponse,
  memberList,
  profile,
  reactivatedCaFirmMember,
  reactivatedMember,
  signInList,
} from '@books/shared';
import type {
  AcceptInvitationBody,
  AssignableRole,
  CaFirmMember,
  CreateInvitationBody,
  Invitation,
  InvitationListQuery,
  LookupInvitationResponse,
  Member,
  MemberListQuery,
  Profile,
  ReactivateMemberBody,
  SetMemberRolesBody,
  SignInQuery,
  UpdateProfileBody,
} from '@books/shared';
import type { z } from 'zod';

import { authSuccess } from './auth.js';
import type { AuthSuccess } from './auth.js';
import { apiFetch } from './client.js';
import type { ApiFetchOptions } from './client.js';
import type { ActingContext } from '../model/session.store.js';

/**
 * Users, team, invitations and the caller's own profile (T-0702, T-0703). Parsed with
 * `@books/shared/users` in dev and test builds only, the `companies.ts` convention.
 *
 * A scope is named explicitly in the route AND in the context header, so a request can never
 * leak into whichever context the store holds when it is sent.
 */

export type UsersScope = { kind: 'company'; companyId: string } | { kind: 'ca_firm'; firmId: string };

const CONTRACT_CHECK_ENABLED = import.meta.env.DEV;

function checked<S extends z.ZodTypeAny>(schema: S, raw: unknown, what: string): z.infer<S> {
  if (CONTRACT_CHECK_ENABLED) {
    const result = schema.safeParse(raw);
    if (!result.success) {
      throw new Error(`shared/api/users.ts: ${what} did not match the shared schema: ${result.error.message}`);
    }
  }
  return raw as z.infer<S>;
}

function withQuery(path: string, query: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

/** The route prefix and context header of a company or firm; also used by `customRoles.ts`. */
export function scopeRequest(scope: UsersScope): { prefix: string; options: Pick<ApiFetchOptions, 'companyId' | 'acting'> } {
  if (scope.kind === 'company') {
    return { prefix: `/companies/${scope.companyId}`, options: { companyId: scope.companyId } };
  }
  const acting: ActingContext = { kind: 'scope', scopeType: 'ca_firm', scopeId: scope.firmId };
  return { prefix: `/ca-firms/${scope.firmId}`, options: { acting } };
}

export type MemberRow = Member & { firmWide?: boolean | undefined };

export async function listMembers(scope: UsersScope, query: Partial<MemberListQuery>, signal?: AbortSignal) {
  const { prefix, options } = scopeRequest(scope);
  const raw = await apiFetch<unknown>(withQuery(`${prefix}/members`, query), { ...options, signal });
  return scope.kind === 'company'
    ? checked(memberList, raw, 'GET members')
    : checked(caFirmMemberList, raw, 'GET members');
}

/** T-6507: sign-ins of the people here, newest first. */
export async function listSignIns(scope: UsersScope, query: Partial<SignInQuery>, signal?: AbortSignal) {
  const { prefix, options } = scopeRequest(scope);
  return checked(signInList, await apiFetch<unknown>(withQuery(`${prefix}/sign-ins`, query), { ...options, signal }), 'GET sign-ins');
}

export async function listAssignableRoles(scope: UsersScope, signal?: AbortSignal): Promise<AssignableRole[]> {
  const { prefix, options } = scopeRequest(scope);
  const raw = await apiFetch<unknown>(`${prefix}/assignable-roles`, { ...options, signal });
  return checked(assignableRoleList, raw, 'GET assignable-roles');
}

export async function setMemberRoles(scope: UsersScope, userId: string, body: SetMemberRolesBody): Promise<MemberRow> {
  const { prefix, options } = scopeRequest(scope);
  const raw = await apiFetch<unknown>(`${prefix}/members/${userId}/roles`, { ...options, method: 'PUT', body });
  return raw as MemberRow;
}

export async function deactivateMember(scope: UsersScope, userId: string): Promise<MemberRow> {
  const { prefix, options } = scopeRequest(scope);
  const raw = await apiFetch<unknown>(`${prefix}/members/${userId}/deactivate`, { ...options, method: 'POST' });
  return raw as MemberRow;
}

export async function reactivateMember(
  scope: UsersScope,
  userId: string,
  body: ReactivateMemberBody,
): Promise<MemberRow & { skippedRoleIds: string[] }> {
  const { prefix, options } = scopeRequest(scope);
  const raw = await apiFetch<unknown>(`${prefix}/members/${userId}/reactivate`, { ...options, method: 'POST', body });
  return checked(scope.kind === 'company' ? reactivatedMember : reactivatedCaFirmMember, raw, 'POST reactivate') as MemberRow & {
    skippedRoleIds: string[];
  };
}

// ------------------------------------------------------------- invitations

export async function listInvitations(scope: UsersScope, query: Partial<InvitationListQuery>, signal?: AbortSignal) {
  const { prefix, options } = scopeRequest(scope);
  const raw = await apiFetch<unknown>(withQuery(`${prefix}/invitations`, query), { ...options, signal });
  return checked(invitationList, raw, 'GET invitations');
}

export async function createInvitation(scope: UsersScope, body: CreateInvitationBody): Promise<Invitation> {
  const { prefix, options } = scopeRequest(scope);
  const raw = await apiFetch<unknown>(`${prefix}/invitations`, { ...options, method: 'POST', body });
  return checked(invitation, raw, 'POST invitations');
}

export async function resendInvitation(scope: UsersScope, invitationId: string): Promise<Invitation> {
  const { prefix, options } = scopeRequest(scope);
  const raw = await apiFetch<unknown>(`${prefix}/invitations/${invitationId}/resend`, { ...options, method: 'POST' });
  return checked(invitation, raw, 'POST resend');
}

export async function revokeInvitation(scope: UsersScope, invitationId: string): Promise<Invitation> {
  const { prefix, options } = scopeRequest(scope);
  const raw = await apiFetch<unknown>(`${prefix}/invitations/${invitationId}/revoke`, { ...options, method: 'POST' });
  return checked(invitation, raw, 'POST revoke');
}

/** Public. The token comes from the URL fragment and travels in the body only. */
export async function lookupInvitation(token: string, signal?: AbortSignal): Promise<LookupInvitationResponse> {
  const raw = await apiFetch<unknown>('/auth/invitations/lookup', { method: 'POST', body: { token }, acting: null, signal });
  return checked(lookupInvitationResponse, raw, 'POST invitations/lookup');
}

/** Public. Answers with the same shape as a login, so the caller signs in with it. */
export async function acceptInvitation(body: AcceptInvitationBody): Promise<AuthSuccess> {
  const raw = await apiFetch<unknown>('/auth/invitations/accept', { method: 'POST', body, acting: null });
  return authSuccess.parse(raw);
}

// ----------------------------------------------------------------- profile

export async function getMyProfile(signal?: AbortSignal): Promise<Profile> {
  const raw = await apiFetch<unknown>('/me/profile', { acting: null, signal });
  return checked(profile, raw, 'GET /me/profile');
}

export async function updateMyProfile(body: UpdateProfileBody): Promise<Profile> {
  const raw = await apiFetch<unknown>('/me/profile', { method: 'PATCH', body, acting: null });
  return checked(profile, raw, 'PATCH /me/profile');
}

export type { CaFirmMember };

/** Keys for the users, team and invitation lists. `QueryProvider` drops `['users']` on a context switch. */
export const usersKeys = {
  all: ['users'] as const,
  members: (scope: UsersScope, query: Partial<MemberListQuery>) => ['users', scopeKey(scope), 'members', query] as const,
  invitations: (scope: UsersScope, query: Partial<InvitationListQuery>) => ['users', scopeKey(scope), 'invitations', query] as const,
  assignable: (scope: UsersScope) => ['users', scopeKey(scope), 'assignable'] as const,
  profile: ['users', 'me', 'profile'] as const,
};

export function scopeKey(scope: UsersScope): string {
  return scope.kind === 'company' ? `company:${scope.companyId}` : `ca_firm:${scope.firmId}`;
}
