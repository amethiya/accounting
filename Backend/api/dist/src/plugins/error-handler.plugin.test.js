import { ERROR_CODES } from '@books/shared';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { errorHandlerPlugin } from './error-handler.plugin.js';
import { AppError } from '../common/errors.js';
async function buildTestApp() {
    const app = Fastify({ logger: false });
    await app.register(errorHandlerPlugin);
    app.get('/boom-app-error', async () => {
        throw new AppError('MASTERS_PARTY_NOT_FOUND');
    });
    app.get('/boom-unhandled', async () => {
        throw new Error('something broke internally, with sensitive detail');
    });
    await app.ready();
    return app;
}
describe('errorHandlerPlugin', () => {
    it('returns the error envelope for a thrown AppError', async () => {
        const app = await buildTestApp();
        const response = await app.inject({ method: 'GET', url: '/boom-app-error' });
        expect(response.statusCode).toBe(404);
        expect(response.json()).toEqual({
            error: { code: ERROR_CODES.NOT_FOUND, reason: 'MASTERS_PARTY_NOT_FOUND', message: 'Party not found.' },
        });
        await app.close();
    });
    it('returns a generic INTERNAL envelope for an unhandled error, without leaking its message', async () => {
        const app = await buildTestApp();
        const response = await app.inject({ method: 'GET', url: '/boom-unhandled' });
        expect(response.statusCode).toBe(500);
        expect(response.json()).toEqual({
            error: { code: ERROR_CODES.INTERNAL, reason: 'INTERNAL_UNEXPECTED', message: 'An unexpected error occurred.' },
        });
        await app.close();
    });
});
//# sourceMappingURL=error-handler.plugin.test.js.map