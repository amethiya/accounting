import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { Location } from 'react-router-dom';

import { discardLogin, listAdminScopes, login, loginInScope } from '../../../shared/api/index.js';
import type { AdminScope, AuthSuccess, LoginRequest } from '../../../shared/api/index.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

interface LoginLocationState {
  from?: Location;
}

type LoginOutcome =
  | { kind: 'mfa' }
  | { kind: 'ready'; session: AuthSuccess }
  | { kind: 'choose'; login: AuthSuccess; scopes: AdminScope[] }
  | { kind: 'noAccess' };

/**
 * Finds where this person works in the admin portal (M44). The server picks a default scope only for someone with a
 * single role assignment; a partner's owner also holds a role in their CA firm, so they arrive with none and the portal
 * reads their scopes: one platform or partner scope is entered at once, several are offered, none is refused.
 */
async function resolveScope(result: AuthSuccess): Promise<LoginOutcome> {
  const type = result.defaultScope?.scopeType;
  if (type === 'platform' || type === 'partner') return { kind: 'ready', session: result };
  const scopes = type === undefined ? await listAdminScopes(result) : [];
  if (scopes.length > 1) return { kind: 'choose', login: result, scopes };
  if (scopes[0]) return { kind: 'ready', session: await loginInScope(result, scopes[0]) };
  await discardLogin(result);
  return { kind: 'noAccess' };
}

/**
 * Drives the single-call login flow: `mfaCode` rides on the same request as
 * the credentials (auth.schema.ts). When the account has MFA enabled and no
 * code was sent yet, the API returns `{ mfaRequired: true }` with no tokens —
 * this hook then remembers the credentials and asks the form to reveal the
 * code field, resubmitting the same credentials plus the code once entered.
 *
 * On a real success, populates the session store (T-0208) and returns the
 * visitor to wherever `RequireAuth` sent them from (`location.state.from`),
 * or `/` when there was nowhere to return to.
 */
export function useLoginFlow() {
  const navigate = useNavigate();
  const location = useLocation();
  const [pendingCredentials, setPendingCredentials] = useState<Pick<LoginRequest, 'email' | 'password'> | null>(
    null,
  );
  const [choice, setChoice] = useState<{ login: AuthSuccess; scopes: AdminScope[] } | null>(null);

  function enter(session: AuthSuccess) {
    useSessionStore.getState().signIn(session);
    const from = (location.state as LoginLocationState | null)?.from;
    const destination = from ? `${from.pathname}${from.search}` : '/';
    navigate(destination, { replace: true });
  }

  const loginMutation = useMutation({
    mutationFn: async (body: LoginRequest): Promise<LoginOutcome> => {
      const result = await login(body);
      return 'mfaRequired' in result ? { kind: 'mfa' } : resolveScope(result);
    },
    onSuccess: (outcome, variables) => {
      if (outcome.kind === 'mfa') setPendingCredentials({ email: variables.email, password: variables.password });
      else if (outcome.kind === 'choose') setChoice(outcome);
      else if (outcome.kind === 'ready') enter(outcome.session);
      else setPendingCredentials(null);
    },
  });

  const chooseMutation = useMutation({
    mutationFn: (scope: AdminScope) => {
      if (!choice) throw new Error('No login is waiting for a choice.');
      return loginInScope(choice.login, scope);
    },
    onSuccess: enter,
  });

  return {
    needsMfaCode: pendingCredentials !== null,
    submit: (values: LoginRequest) =>
      loginMutation.mutate(pendingCredentials ? { ...pendingCredentials, mfaCode: values.mfaCode } : values),
    error: loginMutation.error,
    isSubmitting: loginMutation.isPending,
    /** Signed in correctly, but holds no platform or partner role. */
    noAccess: loginMutation.data?.kind === 'noAccess',
    /** The places to choose from when the account has more than one. */
    scopes: choice?.scopes ?? null,
    choose: (scope: AdminScope) => chooseMutation.mutate(scope),
    chooseError: chooseMutation.error,
    isChoosing: chooseMutation.isPending,
    backToCredentials: () => {
      setPendingCredentials(null);
      loginMutation.reset();
    },
  };
}
