import { describe, expect, it } from 'vitest';

import { LOCALES, PAGE_IDS, parsePath, pathFor } from './routes.js';

describe('page addresses', () => {
  it('reads back every address it makes, with or without a trailing slash', () => {
    for (const locale of LOCALES) {
      for (const page of PAGE_IDS) {
        const path = pathFor(page, locale);
        expect(parsePath(path)).toEqual({ locale, page });
        expect(parsePath(`${path}/`)).toEqual({ locale, page });
      }
    }
  });

  it('does not take a word that starts with "hi" for Hindi', () => {
    expect(parsePath('/history')).toEqual({ locale: 'en', page: null });
    expect(parsePath('/hi/nope')).toEqual({ locale: 'hi', page: null });
  });
});
