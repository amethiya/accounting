import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { Location } from 'react-router-dom';

import { login } from '../../../shared/api/index.js';
import type { LoginRequest } from '../../../shared/api/index.js';
import { useSessionStore } from '../../../shared/model/session.store.js';

interface LoginLocationState {
  from?: Location;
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

  const loginMutation = useMutation({
    mutationFn: (body: LoginRequest) => login(body),
    onSuccess: (result, variables) => {
      if ('mfaRequired' in result) {
        setPendingCredentials({ email: variables.email, password: variables.password });
        return;
      }
      useSessionStore.getState().signIn(result);
      const from = (location.state as LoginLocationState | null)?.from;
      const destination = from ? `${from.pathname}${from.search}` : '/';
      navigate(destination, { replace: true });
    },
  });

  return {
    needsMfaCode: pendingCredentials !== null,
    submit: (values: LoginRequest) =>
      loginMutation.mutate(pendingCredentials ? { ...pendingCredentials, mfaCode: values.mfaCode } : values),
    error: loginMutation.error,
    isSubmitting: loginMutation.isPending,
    backToCredentials: () => {
      setPendingCredentials(null);
      loginMutation.reset();
    },
  };
}
