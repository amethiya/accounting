import { NOTIFICATION_KINDS } from '@books/shared';
import { describe, expect, it } from 'vitest';

import { addDays, hourIst, todayIst } from './notifications.dates.js';
import { FirmTally } from './notifications.due.js';
import { alertSentence } from './notifications.mail.js';
import { requestAudience, reviewersOf } from './notifications.recipients.js';
import type { CompanyPerson } from '../tenancy/tenancy.service.js';

const person = (userId: string, side: 'company' | 'ca_firm', assigned: boolean, ...keys: string[]): CompanyPerson => ({
  userId,
  via: { scopeType: side, scopeId: side === 'company' ? 'company-1' : 'firm-1' },
  assigned,
  keys: new Set(keys),
});
const ids = (people: CompanyPerson[]): string[] => people.map((p) => p.userId);

describe('who is told', () => {
  const owner = person('owner', 'company', false, 'sales.approve', 'tasks.view');
  const clerk = person('clerk', 'company', false, 'sales.create');
  const firmOwner = person('firm-owner', 'ca_firm', false, 'sales.approve', 'tasks.view');
  const manager = person('manager', 'ca_firm', true, 'sales.approve', 'tasks.view');
  const intern = person('intern', 'ca_firm', true, 'tasks.view');
  const all = [owner, clerk, firmOwner, manager, intern];

  it('sends a document for the firm to the assigned staff who may approve it, not to the client or the firm owner', () => {
    expect(ids(reviewersOf(all, 'sales', ['clerk'], 'firm-1'))).toEqual(['manager']);
  });

  it('falls back to the firm owner when no assigned staff member may approve', () => {
    expect(ids(reviewersOf([owner, firmOwner, intern], 'sales', ['clerk'], 'firm-1'))).toEqual(['firm-owner']);
  });

  it('never tells the maker to review their own document', () => {
    expect(ids(reviewersOf([owner, clerk], 'sales', ['owner'], null))).toEqual([]);
    expect(ids(reviewersOf(all, 'sales', ['owner'], null))).toEqual(['manager']);
  });

  it('keeps a request on the side it waits for', () => {
    const may = (p: CompanyPerson): boolean => p.keys.has('tasks.view');
    expect(ids(requestAudience(all, 'client', 'firm-1', may))).toEqual(['owner']);
    expect(ids(requestAudience(all, 'practice', 'firm-1', may))).toEqual(['manager', 'intern']);
    expect(ids(requestAudience(all, 'practice', 'another-firm', may))).toEqual([]);
  });
});

describe('dates in India', () => {
  it('uses the Indian day and hour, not the server one', () => {
    const lateUtc = new Date('2026-03-31T20:00:00Z');
    expect(todayIst(lateUtc)).toBe('2026-04-01');
    expect(hourIst(lateUtc)).toBe(1);
    expect(addDays('2026-02-27', 3)).toBe('2026-03-02');
  });
});

describe('a firm with many unfiled clients', () => {
  it('gets one alert per return and due date, with the count', () => {
    const tally = new FirmTally();
    tally.add('u1', 'f1', 'gstr1', '2026-12-11', true);
    tally.add('u1', 'f1', 'gstr1', '2026-12-11', true);
    tally.add('u1', 'f1', 'gstr3b', '2026-12-20', false);
    expect(tally.drafts('2026-12-23').map((d) => [d.kind, d.params.count])).toEqual([
      ['practice_gst_overdue', 2],
      ['practice_gst_due', 1],
    ]);
  });
});

describe('the email sentence', () => {
  it.each(['en', 'hi'])('exists for every kind in %s and leaves no placeholder behind', (locale) => {
    for (const kind of NOTIFICATION_KINDS) {
      const text = alertSentence(
        { kind, params: { documentType: 'sales_invoice', number: 'INV/1', party: 'Asha', ref: 'REQ-1', title: 'Rent', count: 2, dueOn: '2026-12-11', returnType: 'gstr1' } },
        locale,
      );
      expect(text, kind).not.toMatch(/notification\.text|\{\{|undefined/);
      expect(text.length).toBeGreaterThan(5);
    }
  });

  it('names an unknown document type as a plain document', () => {
    expect(alertSentence({ kind: 'review_returned', params: { documentType: 'something_new', number: null } }, 'en')).toBe('Document was sent back to you for changes');
  });
});
