import type { FastifyRequest } from 'fastify';
/**
 * The caller's effective permission keys for this request, resolved against the
 * ADMITTING assignment (T-0601 D4), exactly as the rbac plugin resolves them.
 * For field-level rules (`value-visibility.ts`). Fail-closed: no auth or tenancy
 * on the request is an error, never an empty-but-allowed answer.
 */
export declare function callerPermissions(request: FastifyRequest): Promise<ReadonlySet<string>>;
