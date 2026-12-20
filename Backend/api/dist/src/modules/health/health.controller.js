import { getHealth } from './health.service.js';
/**
 * Always answers 200 while the process itself is up — a down dependency is
 * reported inside the payload, never turned into a 5xx for the whole app.
 */
export async function getHealthHandler(_request, reply) {
    const health = await getHealth();
    return reply.status(200).send(health);
}
//# sourceMappingURL=health.controller.js.map