import { Redis } from 'ioredis';
import { API_VERSION, HEALTH_CHECK_TIMEOUT_MS } from '../../config/constants.js';
import { env } from '../../config/env.js';
import { pool } from '../../db/client.js';
import { checkParserHealth } from '../../lib/parser-client.js';
function toMessage(error) {
    return error instanceof Error ? error.message : String(error);
}
async function timed(fn) {
    const start = performance.now();
    try {
        const value = await fn();
        return { value, latencyMs: Math.round(performance.now() - start) };
    }
    catch (error) {
        return { error, latencyMs: Math.round(performance.now() - start) };
    }
}
async function checkDb() {
    const result = await timed(() => pool.query('SELECT 1'));
    if ('error' in result) {
        return { ok: false, latencyMs: result.latencyMs, error: toMessage(result.error) };
    }
    return { ok: true, latencyMs: result.latencyMs };
}
async function checkRedis() {
    // A dedicated, short-lived, non-retrying client — the shared BullMQ
    // connection (jobs/queues.ts) is configured to retry forever, which is
    // right for a worker but wrong for a health check that must answer fast.
    const redis = new Redis(env.REDIS_URL, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        retryStrategy: () => null,
        connectTimeout: HEALTH_CHECK_TIMEOUT_MS,
    });
    // ioredis crashes the process on an unhandled 'error' event; the ping
    // below already surfaces the failure, so this listener just needs to exist.
    redis.on('error', () => undefined);
    const result = await timed(async () => {
        await redis.connect();
        await redis.ping();
    });
    await redis.quit().catch(() => redis.disconnect());
    if ('error' in result) {
        return { ok: false, latencyMs: result.latencyMs, error: toMessage(result.error) };
    }
    return { ok: true, latencyMs: result.latencyMs };
}
async function checkParser() {
    const result = await timed(() => checkParserHealth());
    if ('error' in result) {
        return { ok: false, latencyMs: result.latencyMs, error: toMessage(result.error) };
    }
    return { ok: true, latencyMs: result.latencyMs };
}
/**
 * Checks db, redis and the parser service in parallel. Never throws — a
 * failed dependency is reported as `{ ok: false, error }`, not an exception,
 * so the route can always answer 200 (health.controller.ts).
 */
export async function getHealth() {
    const [db, redis, parser] = await Promise.all([checkDb(), checkRedis(), checkParser()]);
    return {
        status: 'ok',
        uptime: process.uptime(),
        version: API_VERSION,
        checks: { db, redis, parser },
    };
}
//# sourceMappingURL=health.service.js.map