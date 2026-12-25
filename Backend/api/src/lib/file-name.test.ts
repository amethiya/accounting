import { describe, expect, it } from 'vitest';

import { cleanFileName } from './file-name.js';

describe('cleanFileName', () => {
  it('keeps the name, without folders and control characters', () => {
    expect(cleanFileName('C:\\bills\\बिल "24".pdf', 'paper')).toBe('बिल "24".pdf');
    expect(cleanFileName('../../a\u0000b.pdf', 'paper')).toBe('ab.pdf');
  });
  it('uses the fallback when nothing is left', () => {
    for (const nothing of ['', '  ', '..', 'folder/']) expect(cleanFileName(nothing, 'paper')).toBe('paper');
  });
  it('cuts a long name before its extension', () => {
    const cut = cleanFileName(`${'x'.repeat(300)}.pdf`, 'paper');
    expect(cut).toHaveLength(200);
    expect(cut.endsWith('.pdf')).toBe(true);
  });
});
