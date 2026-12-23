import { beforeEach, describe, expect, it, vi } from 'vitest';

import { reloadForNewVersion } from './reloadForNewVersion.js';

beforeEach(() => window.sessionStorage.clear());

describe('reloadForNewVersion', () => {
  it('reloads once when a page file of the old version is gone, and lets a repeat show as an error', () => {
    const reload = vi.fn();
    reloadForNewVersion(window, reload);
    const fail = () => window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));
    expect(fail()).toBe(false);
    expect(fail()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
