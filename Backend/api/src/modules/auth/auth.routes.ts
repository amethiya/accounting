import { profile, updateProfileBody } from '@books/shared';
import { z } from 'zod';

import * as controller from './auth.controller.js';
import {
  changePasswordBody,
  forgotPasswordBody,
  loginBody,
  loginResponse,
  meResponse,
  mfaDisableBody,
  mfaEnrollBody,
  mfaEnrollResponse,
  mfaRequiredResponse,
  mfaVerifyBody,
  mfaVerifyResponse,
  refreshBody,
  refreshResponse,
  resetPasswordBody,
  sessionIdParams,
  sessionListResponse,
  userIdParams,
} from './auth.schema.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/** Tries from one address. Sign-in is guarded apart from the general limit, so that one can be generous. */
const LOGIN_LIMIT = { max: 300, timeWindow: '1 minute' };
const RESET_LIMIT = { max: 10, timeWindow: '1 minute' };

/**
 * Registered by app.ts under `${API_PREFIX}` (T-0204). `/auth/login`,
 * `/auth/refresh` and the two forgotten-password calls are the only public routes — nothing else here
 * is reachable without a valid access token (see `selfService` and
 * `requiredPermission` on each route, and common/context.ts's doc comment on
 * why `selfService` exists).
 */
export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/auth/login',
    {
      config: { public: true, rateLimit: LOGIN_LIMIT },
      schema: { tags: ['auth'], body: loginBody, response: { 200: z.union([loginResponse, mfaRequiredResponse]) } },
    },
    controller.login,
  );

  app.post(
    '/auth/refresh',
    {
      config: { public: true },
      schema: { tags: ['auth'], body: refreshBody, response: { 200: refreshResponse } },
    },
    controller.refresh,
  );

  // The answer is the same whether or not the email has an account.
  app.post(
    '/auth/forgot-password',
    {
      config: { public: true, rateLimit: RESET_LIMIT },
      schema: { tags: ['auth'], summary: 'Email a link that sets a new password (public, rate-limited)', body: forgotPasswordBody, response: { 204: z.void() } },
    },
    controller.forgotPassword,
  );

  app.post(
    '/auth/reset-password',
    {
      config: { public: true, rateLimit: RESET_LIMIT },
      schema: { tags: ['auth'], summary: 'Set a new password with the link from the email (public, rate-limited)', body: resetPasswordBody, response: { 204: z.void() } },
    },
    controller.resetPassword,
  );

  app.post(
    '/auth/logout',
    {
      config: { selfService: true },
      schema: { tags: ['auth'], response: { 204: z.void() } },
    },
    controller.logout,
  );

  app.get(
    '/auth/me',
    {
      config: { selfService: true },
      schema: { tags: ['auth'], response: { 200: meResponse } },
    },
    controller.getMe,
  );

  app.post(
    '/auth/change-password',
    {
      config: { selfService: true },
      schema: { tags: ['auth'], body: changePasswordBody, response: { 204: z.void() } },
    },
    controller.changePassword,
  );

  app.post(
    '/auth/mfa/enroll',
    {
      config: { selfService: true },
      schema: { tags: ['auth'], body: mfaEnrollBody, response: { 200: mfaEnrollResponse } },
    },
    controller.enrollMfa,
  );

  app.post(
    '/auth/mfa/verify',
    {
      config: { selfService: true },
      schema: { tags: ['auth'], body: mfaVerifyBody, response: { 200: mfaVerifyResponse } },
    },
    controller.verifyMfa,
  );

  // T-0702 D9: the user's own profile. `selfService` and the id is always the session's.
  app.get(
    '/me/profile',
    {
      config: { selfService: true },
      schema: { tags: ['auth'], summary: 'Own profile: name, mobile number and language', response: { 200: profile } },
    },
    controller.getProfile,
  );

  app.patch(
    '/me/profile',
    {
      config: { selfService: true },
      schema: {
        tags: ['auth'],
        summary: 'Edit own name, mobile number and language (the language follows the user to every device)',
        body: updateProfileBody,
        response: { 200: profile },
      },
    },
    controller.updateProfile,
  );

  app.post(
    '/auth/mfa/disable',
    {
      config: { selfService: true },
      schema: { tags: ['auth'], body: mfaDisableBody, response: { 204: z.void() } },
    },
    controller.disableMfa,
  );

  // Design doc §4.1. No response schema: this is a hand-rolled SSE stream
  // (controller.streamEvents hijacks the reply), not a normal JSON response.
  app.get(
    '/events',
    {
      config: { selfService: true },
      schema: { tags: ['auth'], hide: true },
    },
    controller.streamEvents,
  );

  // Design doc §5 — administrative session management. Reuses `users.view` /
  // `users.edit` deliberately (HANDOFF §5.2 fixes the action vocabulary; see
  // the design doc's own note on this).
  app.get(
    '/users/:userId/sessions',
    {
      config: { requiredPermission: 'users.view' },
      schema: { tags: ['auth'], params: userIdParams, response: { 200: sessionListResponse } },
    },
    controller.listSessions,
  );

  app.delete(
    '/users/:userId/sessions/:sid',
    {
      config: { requiredPermission: 'users.edit' },
      schema: { tags: ['auth'], params: sessionIdParams, response: { 204: z.void() } },
    },
    controller.revokeSession,
  );
};
