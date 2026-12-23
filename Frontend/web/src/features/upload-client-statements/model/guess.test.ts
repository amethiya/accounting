import { describe, expect, it } from 'vitest';

import { guessTarget } from './guess.js';
import { ID, clients } from '../../../shared/testing/practiceClientFixtures.js';

const none = { clientId: null, bankAccountId: null };

describe('guessTarget', () => {
  it.each([
    ['the client name and the account ending', 'Alpha_Traders_HDFC_XX4321_Nov2026.pdf', { clientId: ID(1), bankAccountId: ID(11) }],
    ['a full account number', 'alpha traders 50100012348765.csv', { clientId: ID(1), bankAccountId: ID(12) }],
    ['a name written as one word', 'AlphaTraders-4321.xlsx', { clientId: ID(1), bankAccountId: ID(11) }],
    ['a client with one account', 'beta stores november.pdf', { clientId: ID(2), bankAccountId: ID(21) }],
    ['only the account ending', 'statement_xxxx8765.pdf', { clientId: ID(1), bankAccountId: ID(12) }],
  ])('uses %s', (_what, file, expected) => {
    expect(guessTarget(file, clients)).toEqual(expected);
  });

  it('leaves the account open when the client has several and none fits', () => {
    expect(guessTarget('Alpha Traders November.pdf', clients)).toEqual({ clientId: ID(1), bankAccountId: null });
  });

  it('does not take a year for an account number', () => {
    expect(guessTarget('statement november 2026.pdf', clients)).toEqual(none);
  });

  it('guesses nothing for a name that fits no client', () => {
    expect(guessTarget('scan001.pdf', clients)).toEqual(none);
  });

  it('guesses nothing when two clients fit equally well', () => {
    const twins = [
      { id: ID(5), name: 'Asha Traders', accounts: [{ id: ID(51), name: 'A', last4: '1111' }] },
      { id: ID(6), name: 'Asha Traders Ltd', accounts: [{ id: ID(61), name: 'B', last4: '1111' }] },
    ];
    expect(guessTarget('asha traders 1111.pdf', twins)).toEqual(none);
  });

  it('prefers the longer name when one client name contains another', () => {
    const pair = [
      { id: ID(5), name: 'Asha Traders', accounts: [{ id: ID(51), name: 'A', last4: '1111' }] },
      { id: ID(6), name: 'Asha Traders Pune', accounts: [{ id: ID(61), name: 'B', last4: '2222' }] },
    ];
    expect(guessTarget('Asha Traders Pune.pdf', pair).clientId).toBe(ID(6));
    expect(guessTarget('Asha Traders.pdf', pair).clientId).toBe(ID(5));
  });

  it('reads names in Hindi', () => {
    const hindi = [{ id: ID(7), name: 'आशा ट्रेडर्स', accounts: [{ id: ID(71), name: 'A', last4: '1111' }] }];
    expect(guessTarget('आशा ट्रेडर्स नवंबर.pdf', hindi).clientId).toBe(ID(7));
  });
});
