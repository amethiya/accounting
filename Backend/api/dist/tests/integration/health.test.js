import supertest from 'supertest';
import { describe, expect, it } from 'vitest';
import { readyTestApp } from './helpers/test-app.js';
import { buildApp } from '../../src/app.js';
describe('GET /api/v1/health', () => {
    it('returns 200 with the documented shape even when every dependency is down', async () => {
        const app = buildApp();
        await readyTestApp(app);
        const response = await supertest(app.server).get('/api/v1/health');
        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({
            status: 'ok',
            checks: {
                db: { ok: false },
                redis: { ok: false },
                parser: { ok: false },
            },
        });
        expect(typeof response.body.uptime).toBe('number');
        expect(typeof response.body.version).toBe('string');
        await app.close();
    });
});
//# sourceMappingURL=health.test.js.map