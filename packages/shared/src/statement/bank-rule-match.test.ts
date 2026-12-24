import { describe, expect, it } from 'vitest';

import { bankRuleKey, bankRuleMatcher, bankRuleWords, rememberBankRule, suggestBankRuleText, type BankRuleLine, type PreparedBankRule } from './bank-rule-match.js';
import { saveBankRuleBody } from './bank-rules.js';

const ID = '00000000-0000-4000-8000-000000000001';
const line = (over: Partial<BankRuleLine> = {}): BankRuleLine => ({ bankAccountId: 'bank-1', narration: 'UPI/DR/512098/Ramesh Kumar/HDFC', reference: null, partyRaw: null, debit: '12000.00', credit: null, ...over });
const rule = (over: Partial<PreparedBankRule> = {}): PreparedBankRule => ({
  id: 'r1', statementPartyId: 'rent', matchText: 'UPI RAMESH', direction: 'any', bankAccountId: null, amountMin: null, amountMax: null, ...over,
});
const winner = (rules: PreparedBankRule[], l = line()) => bankRuleMatcher(rules)(l)?.id ?? null;

describe('words', () => {
  it('splits on anything that is not a letter or number, in any script', () => {
    expect(bankRuleWords('UPI/DR/512/Ramesh-Kumar')).toEqual(['UPI', 'DR', '512', 'RAMESH', 'KUMAR']);
    expect(bankRuleWords('किराया, रमेश')).toEqual(['किराया', 'रमेश']);
  });
  it('gives one key for the same words in any order', () => {
    expect(bankRuleKey('ramesh  UPI')).toBe(bankRuleKey('UPI/Ramesh/upi'));
  });
});

describe('matching', () => {
  it('finds all words in any order, and only as whole words', () => {
    expect(winner([rule()])).toBe('r1');
    expect(winner([rule({ matchText: 'RAMESH UPI' })])).toBe('r1');
    expect(winner([rule({ matchText: 'RAM' })])).toBeNull();
    expect(winner([rule({ matchText: 'UPI SURESH' })])).toBeNull();
  });
  it('also reads the reference and the name', () => {
    expect(winner([rule({ matchText: 'LANDLORD' })], line({ partyRaw: 'Landlord' }))).toBe('r1');
    expect(winner([rule({ matchText: 'INV77' })], line({ reference: 'INV77' }))).toBe('r1');
  });
  it('respects money in or out, the bank account and the amount', () => {
    expect(winner([rule({ direction: 'credit' })])).toBeNull();
    expect(winner([rule({ bankAccountId: 'bank-2' })])).toBeNull();
    expect(winner([rule({ amountMin: '12000', amountMax: '12000.00' })])).toBe('r1');
    expect(winner([rule({ amountMax: '11999.99' })])).toBeNull();
    expect(winner([rule({ amountMin: '12000.01' })])).toBeNull();
  });
  it('lets the more exact rule win, in any order of the list', () => {
    const exact = rule({ id: 'r2', statementPartyId: 'salary', matchText: 'UPI RAMESH KUMAR' });
    expect(winner([rule(), exact])).toBe('r2');
    expect(winner([exact, rule()])).toBe('r2');
    expect(winner([rule(), rule({ id: 'r3', statementPartyId: 'deposit', amountMin: '10000.00' })])).toBe('r3');
  });
  it('leaves the line alone when two equal rules disagree, not when they agree', () => {
    const other = rule({ id: 'r2', matchText: 'RAMESH HDFC', statementPartyId: 'loan' });
    expect(winner([rule(), other])).toBeNull();
    expect(winner([rule(), { ...other, statementPartyId: 'rent' }])).toBe('r1');
  });
  it('never matches without words', () => {
    expect(winner([rule({ matchText: '///' })])).toBeNull();
  });
});

describe('suggested words', () => {
  it('prefers the name on the line', () => {
    expect(suggestBankRuleText([{ narration: 'UPI/DR/512/RAMESH KUMAR/YESB', reference: null, partyRaw: 'Ramesh Kumar' }])).toBe('RAMESH KUMAR');
  });
  it('keeps only what every line shares', () => {
    const of = (narration: string) => ({ narration, reference: null, partyRaw: null });
    expect(suggestBankRuleText([of('NEFT DR 88 ACME TRADERS JUNE'), of('NEFT DR 91 ACME TRADERS JULY')])).toBe('ACME TRADERS');
    expect(suggestBankRuleText([of('ATM 4411'), of('NEFT 9921')])).toBe('');
    expect(suggestBankRuleText([])).toBe('');
  });
});

describe('what is accepted', () => {
  it('refuses words so short they catch everything', () => {
    expect(rememberBankRule.safeParse({ matchText: 'TO' }).success).toBe(false);
    expect(rememberBankRule.safeParse({ matchText: '--- ---' }).success).toBe(false);
    expect(rememberBankRule.parse({ matchText: ' RENT ' })).toEqual({ matchText: 'RENT', direction: 'any' });
  });
  it('refuses a lowest amount above the highest', () => {
    const body = { matchText: 'RENT', target: { kind: 'ledger', id: ID } };
    expect(saveBankRuleBody.safeParse({ ...body, amountMin: '10', amountMax: '9.99' }).success).toBe(false);
    expect(saveBankRuleBody.parse({ ...body, amountMin: '9.99', amountMax: '10' })).toMatchObject({ direction: 'any', bankAccountId: null, applyNow: false });
  });
});
