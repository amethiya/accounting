import { describe, expect, it } from 'vitest';
import { getHealth } from './health.service.js';
// tests/setup.ts points DATABASE_URL, REDIS_URL and PARSER_SERVICE_URL at
// 127.0.0.1:1 (nothing listens there, connections refuse instantly) so this
// suite never needs Postgres, Redis or the parser service running.
describe('getHealth', () => {
    it('reports status ok and never throws, even with every dependency down', async () => {
        const health = await getHealth();
        expect(health.status).toBe('ok');
        expect(typeof health.uptime).toBe('number');
        expect(typeof health.version).toBe('string');
    });
    it('reports parser.ok === false with a readable error when PARSER_SERVICE_URL points nowhere', async () => {
        const health = await getHealth();
        expect(health.checks.parser.ok).toBe(false);
        expect(health.checks.parser.error).toBeTruthy();
    });
    it('reports db and redis as unreachable too, without throwing', async () => {
        const health = await getHealth();
        expect(health.checks.db.ok).toBe(false);
        expect(health.checks.db.error).toBeTruthy();
        expect(health.checks.redis.ok).toBe(false);
        expect(health.checks.redis.error).toBeTruthy();
    });
});
//# sourceMappingURL=health.test.js.map