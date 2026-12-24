import { describe, expect, it } from 'vitest';

import { messagesIn } from './whatsapp.inbox.js';
import { likelyPeriod, readWords } from './whatsapp.words.js';

const TODAY = '2026-12-23';
const read = (text: string) => {
  const { kind, period } = readWords(text, TODAY);
  return [kind, period];
};

describe('the words next to a photo', () => {
  it('finds what it is and for which month, in English, Hindi and Hindi in English letters', () => {
    expect(read('Sales bill November')).toEqual(['sales_bill', '2026-11']);
    expect(read('kharid oct')).toEqual(['purchase_bill', '2026-10']);
    expect(read('बिक्री नवंबर')).toEqual(['sales_bill', '2026-11']);
    expect(read('बैंक स्टेटमेंट')).toEqual(['bank_statement', null]);
    expect(read('bank statement of sales account')).toEqual(['bank_statement', null]);
    expect(read('petrol kharcha')).toEqual(['expense', null]);
  });

  it('takes the latest month that is not in the future', () => {
    expect(read('December')[1]).toBe('2026-12');
    expect(readWords('December', '2027-01-04').period).toBe('2026-12');
    expect(read('march 2025')[1]).toBe('2025-03');
    expect(read('march 2027')[1]).toBeNull();
  });

  it('does not guess', () => {
    expect(read('may I send more tomorrow please sir')).toEqual([null, null]);
    expect(read('may')[1]).toBe('2026-05');
    expect(read('good morning')).toEqual([null, null]);
    expect(read('decent, marching, junior')).toEqual([null, null]);
  });

  it('reads a numbered answer only when it stands alone', () => {
    expect(readWords(' 2. ', TODAY).number).toBe(2);
    expect(readWords('2 bills', TODAY).number).toBeNull();
    expect(readWords('0', TODAY).number).toBeNull();
    expect(readWords('Change', TODAY).change).toBe(true);
    expect(readWords('change the bill', TODAY).change).toBe(false);
  });

  it('takes papers of the first days of a month for the month before', () => {
    expect(likelyPeriod('2027-01-10')).toBe('2026-12');
    expect(likelyPeriod('2027-01-11')).toBe('2027-01');
  });
});

describe('what WhatsApp sends', () => {
  const wrap = (messages: unknown[]) => JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '1' }, messages } }] }] });
  it('keeps the good messages when one of them is odd', () => {
    const got = messagesIn(wrap([{ id: 'a', from: '919800000000', type: 'document', document: { id: 'm', filename: 'nov.pdf' } }, { odd: true }, { id: 'b', from: '919800000000', type: 'sticker' }]), '1');
    expect(got.map((m) => [m.providerId, m.type, m.fileName])).toEqual([['a', 'file', 'nov.pdf'], ['b', 'other', null]]);
  });
  it('cuts long words, and reads nothing from what is not a message', () => {
    expect(messagesIn(wrap([{ id: 'a', from: '919800000000', type: 'text', text: { body: 'x'.repeat(5000) } }]), '1')[0]!.body).toHaveLength(1000);
    for (const raw of ['', '[]', '{"entry":1}', wrap([])]) expect(messagesIn(raw, '1')).toEqual([]);
  });
});
