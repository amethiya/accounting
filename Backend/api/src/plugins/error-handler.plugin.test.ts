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

  app.get<{ Params: { code: string } }>('/boom-database/:code', async (request) => {
    throw Object.assign(new Error('raw database text'), { severity: 'ERROR', code: request.params.code });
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

  it.each([
    ['an impossible date', '22008'],
    ['text that is not a date', '22007'],
    ['a number too big for the column', '22003'],
    ['a null character', '22021'],
    ['text that does not fit the type', '22P02'],
  ])('answers 400 when the database refuses %s', async (_what, code) => {
    const app = await buildTestApp();

    const response = await app.inject({ method: 'GET', url: `/boom-database/${code}` });

    expect(response.statusCode).toBe(400);
    expect(response.json().error).toMatchObject({ code: ERROR_CODES.VALIDATION_FAILED, reason: 'REQUEST_VALIDATION_FAILED' });
    expect(response.body).not.toContain('raw database text');

    await app.close();
  });

  it('keeps a real database fault a 500', async () => {
    const app = await buildTestApp();

    expect((await app.inject({ method: 'GET', url: '/boom-database/25P02' })).statusCode).toBe(500);

    await app.close();
  });
});
