import { describe, expect, it } from 'vitest';

import {
  extractReceiptResponse,
  extractStatementRequest,
  extractStatementResponse,
} from './parser-contract.js';
import sample from '../fixtures/parser-sample.json' with { type: 'json' };

/**
 * The Node half of the contract test. `Backend/parser/tests/test_contract.py`
 * validates the SAME fixture against the Pydantic models. Both must pass.
 */
describe('parser contract', () => {
  it('accepts the shared sample statement response', () => {
    expect(() => extractStatementResponse.parse(sample.statementResponse)).not.toThrow();
  });

  it('accepts the shared sample receipt response', () => {
    expect(() => extractReceiptResponse.parse(sample.receiptResponse)).not.toThrow();
  });

  it('rejects a money value sent as a number rather than a decimal string', () => {
    const broken = structuredClone(sample.statementResponse) as unknown as {
      rows: { debit: unknown }[];
    };
    broken.rows[0]!.debit = 18500;
    expect(() => extractStatementResponse.parse(broken)).toThrow();
  });

  it('requires exactly one of filePath or fileUrl', () => {
    expect(() => extractStatementRequest.parse({ fileType: 'pdf' })).toThrow();
    expect(() =>
      extractStatementRequest.parse({
        fileType: 'pdf',
        filePath: 'statements/hdfc-apr.pdf',
        fileUrl: 'https://example.test/x.pdf',
      }),
    ).toThrow();
    expect(() =>
      extractStatementRequest.parse({ fileType: 'pdf', filePath: 'statements/hdfc-apr.pdf' }),
    ).not.toThrow();
  });
});
