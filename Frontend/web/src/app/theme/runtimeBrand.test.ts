import type { CurrentBrand, PublicBrand } from '@books/shared';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { TEST_BRAND } from '../../shared/testing/testBrand.js';

const getPublicBrand = vi.fn<(host: string) => Promise<PublicBrand>>();
vi.mock('../../shared/api/brand.js', () => ({ getPublicBrand, resolveBrandAssetUrl: (path: string) => path }));

const answer = (name: string, source: 'host' | 'default', id: string): PublicBrand => ({
  brandId: id,
  version: 1,
  source,
  partnerSlug: source === 'host' ? id : null,
  brand: { ...TEST_BRAND, name } as PublicBrand['brand'],
  faviconUrl: null,
  support: { email: null, phone: null, url: null },
  poweredBy: { visible: false, platformName: '' },
});
const PLATFORM = answer('Platform', 'default', 'p');
const SHARMA: CurrentBrand = { ...answer('Sharma Books', 'host', 's'), appUrl: 'https://books.sharma.test' };
const GUPTA: CurrentBrand = { ...answer('Gupta Books', 'host', 'g'), appUrl: 'https://gupta.test' };

/** The module keeps the brand on screen, so each test opens a fresh page. */
async function openPage(host: PublicBrand) {
  vi.resetModules();
  getPublicBrand.mockResolvedValue(host);
  const page = await import('./loadRuntimeBrand.js');
  page.setInstalledBrand(page.initialRuntimeBrand('app.test'));
  const first = page.getInstalledBrand()?.brand.name;
  page.signalI18nReady();
  await page.loadRuntimeBrand('app.test');
  return { ...page, first, shown: () => page.getInstalledBrand()?.brand.name };
}

// The first load of these modules is slow on a busy machine; it should not count against a test.
beforeAll(() => import('./loadRuntimeBrand.js'), 60_000);
beforeEach(() => {
  window.localStorage.clear();
  getPublicBrand.mockReset();
});

describe('whose look is shown (T-5601)', () => {
  it("shows the firm's look after sign-in on the platform's address, follows the firm being worked in, and drops it on sign-out", async () => {
    const page = await openPage(PLATFORM);
    expect(page.shown()).toBe('Platform');
    const heard = vi.fn();
    page.subscribeBrand((next) => heard(next.brand.name));

    await page.followContextBrand(() => Promise.resolve(SHARMA));
    expect(page.shown()).toBe('Sharma Books');
    expect(page.getInstalledBrand()?.meta.appUrl).toBe('https://books.sharma.test');
    await page.followContextBrand(() => Promise.resolve(GUPTA));
    expect(page.shown()).toBe('Gupta Books');
    await page.followContextBrand(() => Promise.resolve({ ...PLATFORM, appUrl: 'https://app.test' }));
    expect(page.shown()).toBe('Platform');
    await page.followContextBrand(() => Promise.resolve(SHARMA));
    await page.followContextBrand(null);
    expect(page.shown()).toBe('Platform');
    expect(heard.mock.calls.flat()).toEqual(['Sharma Books', 'Gupta Books', 'Platform', 'Sharma Books', 'Platform']);
  });

  it("opens in the firm's look after a reload, without a flash of the platform's", async () => {
    await (await openPage(PLATFORM)).followContextBrand(() => Promise.resolve(SHARMA));
    const page = await openPage(PLATFORM);
    expect(page.first).toBe('Sharma Books');
    expect(page.shown()).toBe('Sharma Books');
    await page.followContextBrand(null);
    expect((await openPage(PLATFORM)).first).toBe('Platform');
  });

  it("never replaces the look of a firm's own address", async () => {
    const page = await openPage(SHARMA);
    const ask = vi.fn(() => Promise.resolve(GUPTA));
    await page.followContextBrand(ask);
    expect(page.shown()).toBe('Sharma Books');
    expect(ask).not.toHaveBeenCalled();
  });

  it('ignores an answer that arrives after sign-out, and keeps the look when the request fails', async () => {
    const page = await openPage(PLATFORM);
    let reply: (value: CurrentBrand) => void = () => undefined;
    const waiting = page.followContextBrand(() => new Promise((resolve) => (reply = resolve)));
    await page.followContextBrand(null);
    reply(SHARMA);
    await waiting;
    expect(page.shown()).toBe('Platform');

    await page.followContextBrand(() => Promise.resolve(SHARMA));
    await page.followContextBrand(() => Promise.reject(new Error('offline')));
    expect(page.shown()).toBe('Sharma Books');
  });
});
