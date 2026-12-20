import type { FastifyRequest } from 'fastify';

import { permissionScopeOf } from './context.js';
import { AppError } from './errors.js';
import * as rbacService from '../modules/rbac/rbac.service.js';

/**
 * The caller's effective permission keys for this request, resolved against the
 * ADMITTING assignment (T-0601 D4), exactly as the rbac plugin resolves them.
 * For field-level rules (`value-visibility.ts`). Fail-closed: no auth or tenancy
 * on the request is an error, never an empty-but-allowed answer.
 */
export async function callerPermissions(request: FastifyRequest): Promise<ReadonlySet<string>> {
  if (!request.auth || !request.tenancy) throw new AppError('TENANCY_SCOPE_REQUIRED');
  const scope = permissionScopeOf(request.tenancy);
  const keys = await rbacService.getEffectivePermissions(request.auth.userId, scope.scopeType, scope.scopeId);
  return new Set(keys);
}
