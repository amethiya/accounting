import type { FastifyRequest } from 'fastify';
import { describe, expect, it } from 'vitest';

import { uploadName } from './upload-name.js';

const from = (client?: string) => ({ headers: client ? { 'x-session-client': client } : {} }) as unknown as FastifyRequest;

describe('uploadName', () => {
  it('reads the name a phone encoded, in any language', () => {
    expect(uploadName(from('phone'), encodeURIComponent('बिल 24-12.pdf'))).toBe('बिल 24-12.pdf');
    expect(uploadName(from('phone'), '100% paid.pdf')).toBe('100% paid.pdf');
  });
  it('leaves a browser file name alone', () => {
    expect(uploadName(from('web'), 'a%20b.pdf')).toBe('a%20b.pdf');
  });
});
