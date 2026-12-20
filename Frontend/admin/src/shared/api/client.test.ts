// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { apiFetch, ApiError } from './client.js';

describe('apiFetch', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps an error envelope response to a typed ApiError carrying the code', async () => {
    const body = JSON.stringify({
      error: { code: 'VALIDATION_FAILED', message: 'Amount is required.', fields: { amount: ['Required'] } },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(body, { status: 422 })),
    );

    await expect(apiFetch('/whatever')).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      status: 422,
      message: 'Amount is required.',
    });
  });

  it('rejects with an ApiError instance', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not found.' } }), { status: 404 }),
      ),
    );
    await expect(apiFetch('/whatever')).rejects.toBeInstanceOf(ApiError);
  });

  it('resolves the parsed body on a 2xx response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'ok' }), { status: 200 })));
    await expect(apiFetch('/health')).resolves.toEqual({ status: 'ok' });
  });

  it('maps a network failure (API down) to a typed ApiError instead of throwing raw', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('fetch failed')),
    );
    await expect(apiFetch('/health')).rejects.toBeInstanceOf(ApiError);
  });
});
