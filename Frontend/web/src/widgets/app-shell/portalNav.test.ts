import { hasPortalLook } from '@books/shared';
import { describe, expect, it } from 'vitest';

import { NAV_SECTIONS, PORTAL_LEAVES } from './navTree.js';

/** The accountant's customer gets a short menu; anyone who keeps the books gets the whole one. */
describe('the menu of the customer portal', () => {
  const can = (keys: string[]) => (key: string) => keys.includes(key);
  it('is for someone who sends papers and does not keep the books', () => {
    expect(hasPortalLook(can(['portal.create', 'sales.create']))).toBe(true);
    expect(hasPortalLook(can(['portal.create', 'accounting.create']))).toBe(false);
    expect(hasPortalLook(can(['sales.create']))).toBe(false);
  });
  it('names only pages that exist, papers among them', () => {
    const known = new Set<string>(NAV_SECTIONS.flatMap((section) => section.items.map((leaf) => leaf.id)));
    expect([...PORTAL_LEAVES].filter((id) => !known.has(id))).toEqual([]);
    expect([...PORTAL_LEAVES]).toContain('papers');
  });
});
