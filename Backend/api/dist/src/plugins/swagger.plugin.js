import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import fp from 'fastify-plugin';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';
import { API_VERSION } from '../config/constants.js';
const routePrefix = '/docs';
/** OpenAPI docs generated straight from the Zod route schemas, served at /docs. */
export const swaggerPlugin = fp(async (app) => {
    // Third-review fix: /docs and /docs/json were both 401ing — rbac.plugin's
    // fail-closed default (HANDOFF §5.4) denies any route with no
    // `public`/`selfService`/`requiredPermission` marker, and `@fastify/swagger-ui`
    // registers its own routes (the UI page, /json, /yaml, /uiConfig, static
    // assets) internally, so there was nowhere to attach `config.public: true`
    // the way health.routes.ts does directly. This `onRoute` hook, added before
    // `swaggerUi` is registered below, stamps that same marker onto every route
    // it registers under `routePrefix` as fastify creates them — same pattern,
    // applied at the one point this plugin can reach those routes' config.
    app.addHook('onRoute', (routeOptions) => {
        if (routeOptions.url === routePrefix || routeOptions.url.startsWith(`${routePrefix}/`)) {
            routeOptions.config = { ...routeOptions.config, public: true };
        }
    });
    await app.register(swagger, {
        openapi: {
            info: {
                title: 'BooksERP API',
                description: 'Multi-tenant accounting ERP backend (Phase 1 scaffolding).',
                version: API_VERSION,
            },
        },
        transform: jsonSchemaTransform,
    });
    await app.register(swaggerUi, {
        routePrefix,
    });
});
//# sourceMappingURL=swagger.plugin.js.map