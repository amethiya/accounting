import { describe, expect, it } from 'vitest';

import { parseClients } from './parseClients.js';

const row = (over: object) => ({ name: '', legalName: '', gstin: '', pan: '', stateCode: '', ...over });

describe('parseClients', () => {
  it('reads cells pasted from a spreadsheet, in the default order', () => {
    expect(parseClients('Alpha\t27ABCDE1234F1Z5\t\t27\r\nBeta\r\n\r\n')).toEqual([row({ name: 'Alpha', gstin: '27ABCDE1234F1Z5', stateCode: '27' }), row({ name: 'Beta' })]);
  });

  it('follows a header row, ignores unknown columns and turns a state name into its code', () => {
    expect(parseClients('\uFEFFState,Phone,Company Name,Legal name\nDelhi,99,"Gupta, ""G"" & Sons",Gupta LLP')).toEqual([
      row({ name: 'Gupta, "G" & Sons', legalName: 'Gupta LLP', stateCode: '07' }),
    ]);
  });

  it('does not mistake a client called "Client 1" for a heading', () => {
    expect(parseClients('Client 1\nClient 2')).toHaveLength(2);
  });

  it('returns nothing for blank text', () => {
    expect(parseClients(' \n ')).toEqual([]);
  });
});
