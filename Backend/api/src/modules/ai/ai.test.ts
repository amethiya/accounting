import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { bestMatch, plainAmount, plainDate } from './ai.match.js';
import { toJsonSchema } from './ai.schema.js';
import { openKey, sealKey } from './ai.secret.js';
import { toExtract } from './ai.statement.js';
import { fillFigures } from './features/words.js';

describe('the key', () => {
  it('can be read back only from what was sealed, and never looks the same twice', () => {
    const sealed = sealKey('sk-secret-value');
    expect(sealed).not.toContain('secret');
    expect(sealKey('sk-secret-value')).not.toBe(sealed);
    expect(openKey(sealed)).toBe('sk-secret-value');
    expect(openKey(`${sealed.slice(0, -6)}AAAAAA`)).toBeNull();
  });
});

describe('finding our own record for a name that was read', () => {
  const rows = [{ name: 'Sharma Traders Pvt Ltd' }, { name: 'Sharma Transport' }, { name: 'Ramesh Kumar & Sons' }, { name: 'UltraTech Cement 50kg' }];
  const find = (name: string) => bestMatch(name, rows, (r) => [r.name])?.name ?? null;
  it('looks through company endings, order, case and a small slip', () => {
    expect(find('SHARMA TRADERS')).toBe('Sharma Traders Pvt Ltd');
    expect(find('Kumar Ramesh and Sons')).toBe('Ramesh Kumar & Sons');
    expect(find('Ultratech cement')).toBe('UltraTech Cement 50kg');
    expect(find('रमेश')).toBeNull();
  });
  it('chooses nobody when two fit or none does', () => {
    expect(find('Sharma')).toBeNull();
    expect(find('Gupta Electricals')).toBeNull();
    expect(bestMatch('Ramesh', [{ name: 'Ramesh Patel' }, { name: 'Ramesh Shah' }], (r) => [r.name])).toBeNull();
  });
});

describe('figures as printed', () => {
  it.each([['₹ 1,23,456.50', '123456.5'], ['380/-', '380'], ['18%', '18'], ['Rs. 20', '20'], ['20 bags', '20'], ['about 5 or 6', ''], ['-5', ''], ['', ''], ['1.005', '1']])('%s is %s', (printed, plain) => {
    expect(plainAmount(printed)).toBe(plain);
  });
  it('takes only days that exist and have come', () => {
    expect(plainDate('2026-02-28', '2026-12-24')).toBe('2026-02-28');
    expect(['2026-02-30', '2026-12-25', '1999-01-01', '28-02-2026'].map((d) => plainDate(d, '2026-12-24'))).toEqual([null, null, null, null]);
  });
});

it('describes an answer the way every AI company accepts', () => {
  expect(toJsonSchema(z.object({ a: z.string().describe('x'), b: z.array(z.object({ n: z.number().int() })), c: z.enum(['p', 'q']) }))).toEqual({
    type: 'object',
    properties: { a: { type: 'string', description: 'x' }, b: { type: 'array', items: { type: 'object', properties: { n: { type: 'integer' } }, required: ['n'], additionalProperties: false } }, c: { type: 'string', enum: ['p', 'q'] } },
    required: ['a', 'b', 'c'],
    additionalProperties: false,
  });
  expect(() => toJsonSchema(z.object({ a: z.string().nullable() }))).toThrow();
});

it('puts the real figures into a note and drops every sentence with a figure of its own', () => {
  const facts = new Map([['{sales}', '₹1,00,000.00']]);
  expect(fillFigures(['You sold {sales}.', 'That is 20% more.', 'Profit was {profit}.', '', 'बिक्री {sales} रही।', 'बिक्री ५ रही।'], facts)).toEqual(['You sold ₹1,00,000.00.', 'बिक्री ₹1,00,000.00 रही।']);
});

describe('a scanned statement', () => {
  const row = { date: '2026-04-01', narration: 'UPI  RAMESH', reference: '', paidOut: '1,200.5', cameIn: '', balance: '-300', channel: 'upi' as const, name: 'Ramesh', upiId: 'RAMESH@ybl', page: 1 };
  const read = { isStatement: true, accountNumber: 'XX1234', openingBalance: '900.50', closingBalance: '-300', rows: [row] };
  it('becomes the same rows our own reader gives', () => {
    expect(toExtract(read)).toMatchObject({ rows: [{ narration: 'UPI RAMESH', debit: '1200.50', credit: null, balance: '-300.00', counterpartyVpa: 'ramesh@ybl' }], meta: { parserUsed: 'ai', openingBalance: '900.50', periodFrom: '2026-04-01', accountNumber: 'XX1234' } });
  });
  it('is refused as a whole when one row makes no sense', () => {
    expect(toExtract({ ...read, rows: [row, { ...row, cameIn: '5' }] })).toBeNull();
    expect(toExtract({ ...read, rows: [row, { ...row, date: '2026-13-01' }] })).toBeNull();
    expect(toExtract({ ...read, isStatement: false })).toBeNull();
  });
});
