/**
 * The scope whose roles decide this request's permissions (T-0601 D4): the
 * admitting assignment for a company request, the acting scope otherwise.
 */
export function permissionScopeOf(tenancy) {
    return tenancy.via ?? { scopeType: tenancy.scopeType, scopeId: tenancy.scopeId };
}
export {};
//# sourceMappingURL=context.js.map