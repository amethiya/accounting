import { describe, expect, it } from 'vitest';

import { buildAskIndex, rankForQuestion } from './ask.js';
import { WEB_FEATURES } from './entries/web/index.js';

/** M24: real questions against the real guides. */
const index = buildAskIndex(WEB_FEATURES.filter((e) => e.status === 'available' && e.text.en.guide));
const best = (question: string, isVisible = () => true) => rankForQuestion(index, question, { isVisible, limit: 3 })[0]?.entry.text.en.title;

describe('rankForQuestion', () => {
  it.each([
    ['how do I raise a credit note?', 'Credit notes'],
    ['How can I make a new invoice for a customer', 'New invoice'],
    ['who owes me money', 'Receivables'],
    ['how to close the financial year', 'Year-end closing'],
    ['import my bank statement', 'Bank statement uploads'],
    ['क्रेडिट नोट कैसे बनाएँ', 'Credit notes'],
    ['bill kaise banaye', 'Purchase bills'],
  ])('answers "%s" with %s', (question, title) => expect(best(question)).toBe(title));

  it.each(['what is the weather in Mumbai today', 'tell me a joke', 'how do I bake a cake', '???'])('offers nothing for "%s"', (question) => expect(best(question)).toBeUndefined());

  it('never offers a guide the person may not see', () => {
    expect(rankForQuestion(index, 'credit note', { isVisible: () => false, limit: 3 })).toEqual([]);
  });
});
