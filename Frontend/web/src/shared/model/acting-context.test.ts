import { beforeEach, describe, expect, it, vi } from 'vitest';

import { syncActingContext } from './acting-context.js';
import { useSessionStore } from './session.store.js';
import { ApiError } from '../api/client.js';
import { getMyPermissions } from '../api/practice.js';
import { resetSessionForTest, testAuthSuccess } from '../testing/sessionTestUtils.js';

vi.mock('../api/practice.js', () => ({ getMyPermissions: vi.fn(), switchCompany: vi.fn() }));

const companyId = '11111111-1111-4111-8111-111111111111';

describe('syncActingContext after a reload', () => {
  beforeEach(() => {
    resetSessionForTest();
    vi.mocked(getMyPermissions).mockReset();
    useSessionStore.getState().signIn(testAuthSuccess(), { kind: 'company', companyId });
  });

  it('keeps the open company when the server is busy (429)', async () => {
    vi.mocked(getMyPermissions).mockRejectedValue(new ApiError(429, 'RATE_LIMITED', 'Too many requests.'));

    await syncActingContext();

    expect(useSessionStore.getState().actingContext).toEqual({ kind: 'company', companyId });
    expect(getMyPermissions).toHaveBeenCalledTimes(1);
  });

  it('still drops a company the server refuses (403)', async () => {
    vi.mocked(getMyPermissions)
      .mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'No access.'))
      .mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'No access.'));

    await syncActingContext();

    expect(useSessionStore.getState().actingContext).toBeNull();
  });
});
