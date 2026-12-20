import { paginated } from '@books/shared';
import { actorFrom, requireCompanyScope } from './masters.controller.js';
import { idParams, statusBody } from './masters.schema.js';
/**
 * `app` is typed as a plain `FastifyInstance` here, not the
 * `ZodTypeProvider`-flavoured one `masters.routes.ts` itself is written
 * against. `fastify-type-provider-zod`'s response-type resolution cannot
 * resolve a still-generic Zod schema (`TResponse`, not yet bound to a
 * concrete type at this function's definition site) and TypeScript infers
 * the handler's return type as `Promise<never>` — a real limitation of that
 * package's conditional types under genericity, not a runtime issue: the
 * app-wide `validatorCompiler`/`serializerCompiler` (`app.ts`) still
 * validate and serialize every one of these routes against its schema at
 * request time regardless of which type this file uses to describe `app`.
 * Request data is read with an explicit `as` cast below (the same pattern
 * `tenancy.controller.ts` uses for every handler), which is safe precisely
 * because Zod already validated it by the time the handler runs.
 */
export function registerMasterResource(app, config) {
    const base = `/masters/${config.path}`;
    const { responseSchema, listQuerySchema, createBodySchema, updateBodySchema, permissions, ops, fieldRules } = config;
    const present = async (request, row) => (fieldRules ? fieldRules.present(request, row) : row);
    const listResponseSchema = paginated(responseSchema);
    /**
     * `preValidation`, not `preHandler` — see the module doc comment above.
     * Runs before Zod validates params/querystring/body, so a caller with no
     * active company gets `403 COMPANY_REQUIRED` even when the body is also
     * malformed.
     */
    const companyGuard = async (request) => {
        requireCompanyScope(request);
    };
    app.get(base, {
        config: { requiredPermission: permissions.view },
        preValidation: companyGuard,
        schema: { tags: ['masters'], querystring: listQuerySchema, response: { 200: listResponseSchema } },
    }, async (request, reply) => {
        const ctx = requireCompanyScope(request);
        const result = await ops.list(ctx.pg, ctx.companyId, request.query);
        const data = await Promise.all(result.data.map((row) => present(request, row)));
        await reply.status(200).send({ ...result, data });
    });
    app.get(`${base}/:id`, {
        config: { requiredPermission: permissions.view },
        preValidation: companyGuard,
        schema: { tags: ['masters'], params: idParams, response: { 200: responseSchema } },
    }, async (request, reply) => {
        const ctx = requireCompanyScope(request);
        const { id } = request.params;
        const row = await ops.get(ctx.pg, ctx.companyId, id);
        await reply.status(200).send(await present(request, row));
    });
    app.post(base, {
        config: { requiredPermission: permissions.create },
        preValidation: companyGuard,
        schema: { tags: ['masters'], body: createBodySchema, response: { 201: responseSchema } },
    }, async (request, reply) => {
        const ctx = requireCompanyScope(request);
        await fieldRules?.authorizeWrite?.(request, request.body);
        const row = await ops.create(ctx.pg, ctx.companyId, request.body, actorFrom(request));
        await reply.status(201).send(await present(request, row));
    });
    app.patch(`${base}/:id`, {
        config: { requiredPermission: permissions.edit },
        preValidation: companyGuard,
        schema: { tags: ['masters'], params: idParams, body: updateBodySchema, response: { 200: responseSchema } },
    }, async (request, reply) => {
        const ctx = requireCompanyScope(request);
        const { id } = request.params;
        await fieldRules?.authorizeWrite?.(request, request.body);
        const row = await ops.update(ctx.pg, ctx.companyId, id, request.body, actorFrom(request));
        await reply.status(200).send(await present(request, row));
    });
    app.patch(`${base}/:id/status`, {
        config: { requiredPermission: permissions.delete },
        preValidation: companyGuard,
        schema: { tags: ['masters'], params: idParams, body: statusBody, response: { 200: responseSchema } },
    }, async (request, reply) => {
        const ctx = requireCompanyScope(request);
        const { id } = request.params;
        const { status } = request.body;
        const row = await ops.setStatus(ctx.pg, ctx.companyId, id, status, actorFrom(request));
        await reply.status(200).send(await present(request, row));
    });
}
//# sourceMappingURL=masters.resource.js.map