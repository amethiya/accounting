import { describe, expect, it } from 'vitest';

import { loadEnv } from './env.js';

describe('loadEnv', () => {
  it('throws listing every missing variable when the environment is empty', () => {
    expect(() => loadEnv({})).toThrowError(
      /DATABASE_URL[\s\S]*REDIS_URL[\s\S]*JWT_SECRET[\s\S]*JWT_REFRESH_SECRET[\s\S]*FILE_STORAGE_PATH[\s\S]*PARSER_SERVICE_URL[\s\S]*DEFAULT_BRAND[\s\S]*MAIL_FROM[\s\S]*WEB_APP_URL/,
    );
  });

  it('accepts a fully-populated environment and applies defaults', () => {
    const env = loadEnv({
      DATABASE_URL: 'postgresql://test:test@127.0.0.1:1/test',
      REDIS_URL: 'redis://127.0.0.1:1',
      JWT_SECRET: 'secret',
      JWT_REFRESH_SECRET: 'refresh-secret',
      FILE_STORAGE_PATH: './storage',
      PARSER_SERVICE_URL: 'http://127.0.0.1:1',
      DEFAULT_BRAND: 'default',
      MAIL_FROM: 'no-reply@books.test',
      WEB_APP_URL: 'http://localhost:5173',
    });

    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.DEFAULT_BRAND).toBe('default');
  });

  it('rejects a PARSER_SERVICE_URL that is not a URL', () => {
    expect(() =>
      loadEnv({
        DATABASE_URL: 'postgresql://test:test@127.0.0.1:1/test',
        REDIS_URL: 'redis://127.0.0.1:1',
        JWT_SECRET: 'secret',
        JWT_REFRESH_SECRET: 'refresh-secret',
        FILE_STORAGE_PATH: './storage',
        PARSER_SERVICE_URL: 'not-a-url',
        DEFAULT_BRAND: 'default',
        MAIL_FROM: 'no-reply@books.test',
        WEB_APP_URL: 'http://localhost:5173',
      }),
    ).toThrowError(/PARSER_SERVICE_URL/);
  });
});
