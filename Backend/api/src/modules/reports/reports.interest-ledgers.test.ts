import { describe, expect, it } from 'vitest';

import { isInterestOrChargeLedger } from './reports.interest-ledgers.js';

describe('isInterestOrChargeLedger', () => {
  it.each(['Interest Received', 'BANK CHARGES', 'Loan processing fee', 'Penal charges', 'Cheque return charges', 'ब्याज आय', 'बैंक शुल्क'])('matches %s', (name) => {
    expect(isInterestOrChargeLedger(name)).toBe(true);
  });
  it.each(['Rent', 'Sales', 'Freight charges', 'Salaries'])('does not match %s', (name) => {
    expect(isInterestOrChargeLedger(name)).toBe(false);
  });
});
