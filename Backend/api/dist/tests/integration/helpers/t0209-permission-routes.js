export function buildPartnerRoutes(getDemo) {
    return [
        {
            name: 'GET /partners',
            permKey: 'company.view',
            method: 'get',
            path: () => '/api/v1/partners',
            successStatus: 200,
            containmentPasses: () => true,
            containmentFailOutcome: 'forbidden',
        },
        {
            name: 'GET /partners/:id',
            permKey: 'company.view',
            method: 'get',
            path: () => `/api/v1/partners/${getDemo().partnerId}`,
            successStatus: 200,
            containmentPasses: (s) => s === 'platform' || s === 'partner',
            containmentFailOutcome: 'not_found',
        },
        {
            name: 'POST /partners',
            permKey: 'company.create',
            method: 'post',
            path: () => '/api/v1/partners',
            body: () => ({ name: 'Perm Matrix Partner', slug: `perm-matrix-partner-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }),
            successStatus: 201,
            containmentPasses: (s) => s === 'platform',
            containmentFailOutcome: 'forbidden',
        },
        {
            name: 'PATCH /partners/:id',
            permKey: 'company.edit',
            method: 'patch',
            path: () => `/api/v1/partners/${getDemo().partnerId}`,
            body: () => ({ name: 'Demo Partner' }),
            successStatus: 200,
            containmentPasses: (s) => s === 'platform' || s === 'partner',
            containmentFailOutcome: 'forbidden',
        },
    ];
}
export function buildCaFirmRoutes(getDemo) {
    return [
        {
            name: 'GET /ca-firms',
            permKey: 'company.view',
            method: 'get',
            path: () => '/api/v1/ca-firms',
            successStatus: 200,
            containmentPasses: () => true,
            containmentFailOutcome: 'forbidden',
        },
        {
            name: 'GET /ca-firms/:id',
            permKey: 'company.view',
            method: 'get',
            path: () => `/api/v1/ca-firms/${getDemo().caFirmId}`,
            successStatus: 200,
            // Visible to every scope type for THIS target under the demo topology
            // (platform: all; partner: owns it; ca_firm: is it; company: engaged
            // client — seed-demo.ts's ensureCaFirmClient). Genuine RLS-driven 404
            // against a FOREIGN firm is covered by the cross-tenant suite.
            containmentPasses: () => true,
            containmentFailOutcome: 'not_found',
        },
        {
            name: 'POST /ca-firms',
            permKey: 'company.create',
            method: 'post',
            path: () => '/api/v1/ca-firms',
            body: () => ({ name: `Perm Matrix CA Firm ${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }),
            successStatus: 201,
            containmentPasses: (s) => s === 'platform' || s === 'partner',
            containmentFailOutcome: 'forbidden',
        },
        {
            name: 'PATCH /ca-firms/:id',
            permKey: 'company.edit',
            method: 'patch',
            path: () => `/api/v1/ca-firms/${getDemo().caFirmId}`,
            body: () => ({ name: 'Demo CA Firm' }),
            successStatus: 200,
            containmentPasses: (s) => s === 'platform' || s === 'partner',
            containmentFailOutcome: 'forbidden',
        },
    ];
}
export function buildMembershipRoutes(getDemo, getMembershipTargetUserId) {
    return [
        {
            name: 'GET /companies/:id/memberships',
            permKey: 'users.view',
            method: 'get',
            path: () => `/api/v1/companies/${getDemo().companyAId}/memberships`,
            successStatus: 200,
            containmentPasses: (s) => s === 'company',
            containmentFailOutcome: 'forbidden',
        },
        {
            name: 'POST /companies/:id/memberships',
            permKey: 'users.create',
            method: 'post',
            path: () => `/api/v1/companies/${getDemo().companyAId}/memberships`,
            body: () => ({ userId: getMembershipTargetUserId() }),
            successStatus: 201,
            containmentPasses: (s) => s === 'company',
            containmentFailOutcome: 'forbidden',
        },
        {
            name: 'DELETE /companies/:id/memberships/:membershipId',
            permKey: 'users.delete',
            method: 'delete',
            path: () => `/api/v1/companies/${getDemo().companyAId}/memberships/00000000-0000-0000-0000-000000000000`,
            successStatus: 204,
            containmentPasses: (s) => s === 'company',
            containmentFailOutcome: 'forbidden',
            needsFreshMembershipRow: true,
        },
    ];
}
//# sourceMappingURL=t0209-permission-routes.js.map