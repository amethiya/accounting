import {
  acceptInvitationBody,
  assignableRoleList,
  caFirmInvitationIdParams,
  caFirmInvitationParams,
  caFirmMember,
  caFirmMemberList,
  caFirmMemberParams,
  caFirmMemberUserParams,
  companyInvitationIdParams,
  companyInvitationParams,
  companyMemberParams,
  companyMemberUserParams,
  createInvitationBody,
  invitation,
  invitationList,
  invitationListQuery,
  lookupInvitationBody,
  lookupInvitationResponse,
  member,
  memberList,
  memberListQuery,
  partnerInvitationIdParams,
  partnerInvitationParams,
  partnerMemberParams,
  partnerMemberUserParams,
  platformInvitationIdParams,
  platformMemberUserParams,
  reactivateMemberBody,
  reactivatedCaFirmMember,
  reactivatedMember,
  setMemberRolesBody,
  signInList,
  signInQuery,
} from '@books/shared';

import * as controller from './users.controller.js';
import * as invitations from './users.invitations.controller.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
import { loginResponse } from '../auth/auth.schema.js';

/**
 * T-0702 — company users and firm staff (endpoints 1-11). The permission key is
 * necessary, never sufficient: `users.members.service` resolves the scope (the
 * client side for companies, the firm reach rule for firms) and rbac runs
 * T-0701's containment on every role change. `/me/profile` lives in auth.
 *
 * The company and firm families share handlers; only the params and the
 * response schema (firm members add `firmWide`) differ.
 */
export const usersRoutes: FastifyPluginAsyncZod = async (app) => {
  // ---------------------------------------------------------- companies
  app.get(
    '/companies/:id/sign-ins',
    {
      config: { requiredPermission: 'users.view' },
      schema: { tags: ['users'], summary: 'When the people here signed in, and the tries that failed', params: companyMemberParams, querystring: signInQuery, response: { 200: signInList } },
    },
    controller.listSignIns,
  );

  app.get(
    '/companies/:id/members',
    {
      config: { requiredPermission: 'users.view' },
      schema: {
        tags: ['users'],
        summary: "List the company's users with their roles (client side only)",
        params: companyMemberParams,
        querystring: memberListQuery,
        response: { 200: memberList },
      },
    },
    controller.listMembers,
  );

  app.get(
    '/companies/:id/members/:userId',
    {
      config: { requiredPermission: 'users.view' },
      schema: { tags: ['users'], summary: 'One member of the company', params: companyMemberUserParams, response: { 200: member } },
    },
    controller.getMember,
  );

  app.put(
    '/companies/:id/members/:userId/roles',
    {
      config: { requiredPermission: 'users.edit' },
      schema: {
        tags: ['users'],
        summary: "Replace a member's roles (no more than you hold; the company keeps an administrator)",
        params: companyMemberUserParams,
        body: setMemberRolesBody,
        response: { 200: member },
      },
    },
    controller.setMemberRoles,
  );

  app.post(
    '/companies/:id/members/:userId/deactivate',
    {
      config: { requiredPermission: 'users.edit' },
      schema: {
        tags: ['users'],
        summary: "End a member's access to this company only; their roles are remembered",
        params: companyMemberUserParams,
        response: { 200: member },
      },
    },
    controller.deactivateMember,
  );

  app.post(
    '/companies/:id/members/:userId/reactivate',
    {
      config: { requiredPermission: 'users.edit' },
      schema: {
        tags: ['users'],
        summary: 'Bring a deactivated member back with their previous roles, or a given set',
        params: companyMemberUserParams,
        body: reactivateMemberBody,
        response: { 200: reactivatedMember },
      },
    },
    controller.reactivateMember,
  );

  app.get(
    '/companies/:id/assignable-roles',
    {
      config: { requiredPermission: 'users.view' },
      schema: {
        tags: ['users'],
        summary: 'Roles that exist for a company, each flagged with whether you can assign it',
        params: companyMemberParams,
        response: { 200: assignableRoleList },
      },
    },
    controller.listAssignableRoles,
  );

  // ---------------------------------------------------------- CA firms
  app.get(
    '/ca-firms/:firmId/members',
    {
      config: { requiredPermission: 'users.view' },
      schema: {
        tags: ['users'],
        summary: 'Users holding a role in the CA firm, with membership state',
        params: caFirmMemberParams,
        querystring: memberListQuery,
        response: { 200: caFirmMemberList },
      },
    },
    controller.listMembers,
  );

  app.put(
    '/ca-firms/:firmId/members/:userId/roles',
    {
      config: { requiredPermission: 'users.edit' },
      schema: {
        tags: ['users'],
        summary: "Replace a firm member's roles",
        params: caFirmMemberUserParams,
        body: setMemberRolesBody,
        response: { 200: caFirmMember },
      },
    },
    controller.setMemberRoles,
  );

  app.post(
    '/ca-firms/:firmId/members/:userId/deactivate',
    {
      config: { requiredPermission: 'users.edit' },
      schema: {
        tags: ['users'],
        summary: "End a staff member's access to the firm; client staff assignments are kept",
        params: caFirmMemberUserParams,
        response: { 200: caFirmMember },
      },
    },
    controller.deactivateMember,
  );

  app.post(
    '/ca-firms/:firmId/members/:userId/reactivate',
    {
      config: { requiredPermission: 'users.edit' },
      schema: {
        tags: ['users'],
        summary: 'Bring a deactivated staff member back',
        params: caFirmMemberUserParams,
        body: reactivateMemberBody,
        response: { 200: reactivatedCaFirmMember },
      },
    },
    controller.reactivateMember,
  );

  app.get(
    '/ca-firms/:firmId/assignable-roles',
    {
      config: { requiredPermission: 'users.view' },
      schema: {
        tags: ['users'],
        summary: 'Roles that exist for a CA firm, each flagged with whether you can assign it',
        params: caFirmMemberParams,
        response: { 200: assignableRoleList },
      },
    },
    controller.listAssignableRoles,
  );
  app.get(
    '/ca-firms/:firmId/sign-ins',
    {
      config: { requiredPermission: 'users.view' },
      schema: { tags: ['users'], summary: 'When the people here signed in, and the tries that failed', params: caFirmMemberParams, querystring: signInQuery, response: { 200: signInList } },
    },
    controller.listSignIns,
  );

  // ---------------------------------------------------------- partners (M44)
  app.get(
    '/partners/:partnerId/members',
    {
      config: { requiredPermission: 'users.view' },
      schema: { tags: ['users'], summary: 'The people of a partner, with their roles', params: partnerMemberParams, querystring: memberListQuery, response: { 200: memberList } },
    },
    controller.listMembers,
  );
  app.put(
    '/partners/:partnerId/members/:userId/roles',
    {
      config: { requiredPermission: 'users.edit' },
      schema: { tags: ['users'], summary: "Replace a partner member's roles", params: partnerMemberUserParams, body: setMemberRolesBody, response: { 200: member } },
    },
    controller.setMemberRoles,
  );
  app.post(
    '/partners/:partnerId/members/:userId/deactivate',
    {
      config: { requiredPermission: 'users.edit' },
      schema: { tags: ['users'], summary: "End a person's access to the partner", params: partnerMemberUserParams, response: { 200: member } },
    },
    controller.deactivateMember,
  );
  app.post(
    '/partners/:partnerId/members/:userId/reactivate',
    {
      config: { requiredPermission: 'users.edit' },
      schema: {
        tags: ['users'],
        summary: 'Bring a deactivated person back to the partner',
        params: partnerMemberUserParams,
        body: reactivateMemberBody,
        response: { 200: reactivatedMember },
      },
    },
    controller.reactivateMember,
  );
  app.get(
    '/partners/:partnerId/assignable-roles',
    {
      config: { requiredPermission: 'users.view' },
      schema: { tags: ['users'], summary: 'Roles that exist for a partner, each flagged with whether you can assign it', params: partnerMemberParams, response: { 200: assignableRoleList } },
    },
    controller.listAssignableRoles,
  );

  // ---------------------------------------------------------- platform staff (M45)
  app.get(
    '/platform/members',
    {
      config: { requiredPermission: 'users.view' },
      schema: { tags: ['users'], summary: "The platform's own staff, with their roles", querystring: memberListQuery, response: { 200: memberList } },
    },
    controller.listMembers,
  );
  app.put(
    '/platform/members/:userId/roles',
    {
      config: { requiredPermission: 'users.edit' },
      schema: { tags: ['users'], summary: "Replace a staff member's roles (never your own)", params: platformMemberUserParams, body: setMemberRolesBody, response: { 200: member } },
    },
    controller.setMemberRoles,
  );
  app.post(
    '/platform/members/:userId/deactivate',
    {
      config: { requiredPermission: 'users.edit' },
      schema: { tags: ['users'], summary: "End a person's access to the platform", params: platformMemberUserParams, response: { 200: member } },
    },
    controller.deactivateMember,
  );
  app.post(
    '/platform/members/:userId/reactivate',
    {
      config: { requiredPermission: 'users.edit' },
      schema: {
        tags: ['users'],
        summary: 'Bring a deactivated staff member back',
        params: platformMemberUserParams,
        body: reactivateMemberBody,
        response: { 200: reactivatedMember },
      },
    },
    controller.reactivateMember,
  );
  app.get(
    '/platform/assignable-roles',
    {
      config: { requiredPermission: 'users.view' },
      schema: { tags: ['users'], summary: 'Roles that exist for platform staff, each flagged with whether you can assign it', response: { 200: assignableRoleList } },
    },
    controller.listAssignableRoles,
  );

  // ------------------------------------------------ invitations (T-0703)
  const RESEND_LIMIT = {
    max: 5,
    timeWindow: '1 minute',
    // Per invitation, not per IP: the route is authenticated and the id is known before auth runs.
    keyGenerator: (req: { params?: unknown; ip: string }) => `resend:${(req.params as { invitationId?: string } | undefined)?.invitationId ?? req.ip}`,
  };

  for (const family of [
    { prefix: '/companies/:id', params: companyInvitationParams, idParams: companyInvitationIdParams, label: 'company' },
    { prefix: '/ca-firms/:firmId', params: caFirmInvitationParams, idParams: caFirmInvitationIdParams, label: 'CA firm' },
    { prefix: '/partners/:partnerId', params: partnerInvitationParams, idParams: partnerInvitationIdParams, label: 'partner' },
    { prefix: '/platform', params: undefined, idParams: platformInvitationIdParams, label: 'platform staff' },
  ] as const) {
    app.post(
      `${family.prefix}/invitations`,
      {
        config: { requiredPermission: 'users.create' },
        schema: {
          tags: ['users'],
          summary: `Invite a person to the ${family.label} by e-mail with one or more roles (no more than you can assign)`,
          ...(family.params ? { params: family.params } : {}),
          body: createInvitationBody,
          response: { 201: invitation },
        },
      },
      invitations.createInvitation as never,
    );
    app.get(
      `${family.prefix}/invitations`,
      {
        config: { requiredPermission: 'users.view' },
        schema: { tags: ['users'], summary: `Invitations to the ${family.label}`, ...(family.params ? { params: family.params } : {}), querystring: invitationListQuery, response: { 200: invitationList } },
      },
      invitations.listInvitations as never,
    );
    app.post(
      `${family.prefix}/invitations/:invitationId/resend`,
      {
        config: { requiredPermission: 'users.create', rateLimit: RESEND_LIMIT },
        schema: { tags: ['users'], summary: 'Resend: a new link (the old one stops working) and a fresh lifetime', params: family.idParams, response: { 200: invitation } },
      },
      invitations.resendInvitation as never,
    );
    app.post(
      `${family.prefix}/invitations/:invitationId/revoke`,
      {
        config: { requiredPermission: 'users.edit' },
        schema: { tags: ['users'], summary: 'Revoke a pending invitation', params: family.idParams, response: { 200: invitation } },
      },
      invitations.revokeInvitation as never,
    );
  }

  // Public: the token travels in the body (it came from the URL fragment), never in a URL the server sees.
  app.post(
    '/auth/invitations/lookup',
    {
      config: { public: true, rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: { tags: ['auth'], summary: 'What an invitation link is for (public, rate-limited)', body: lookupInvitationBody, response: { 200: lookupInvitationResponse } },
    },
    invitations.lookupInvitation,
  );
  app.post(
    '/auth/invitations/accept',
    {
      config: { public: true, rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: { tags: ['auth'], summary: 'Accept an invitation: set a password (new account) or confirm it (existing), then sign in', body: acceptInvitationBody, response: { 200: loginResponse } },
    },
    invitations.acceptInvitation,
  );
};
