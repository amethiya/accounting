/**
 * The health response shape is defined once in `@books/shared` and re-exported
 * here so route registration reads naturally alongside the rest of the module.
 * Both portals import the same schema, so this endpoint cannot drift from its
 * consumers (HANDOFF §6.5).
 */
export { checkResult, healthResponse as healthResponseSchema } from '@books/shared';
export type { CheckResult, HealthResponse } from '@books/shared';
