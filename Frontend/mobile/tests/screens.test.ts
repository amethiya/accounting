import { NOTIFICATION_KINDS } from '@books/shared';
import type { NotificationKind, NotificationLink } from '@books/shared';

import { screenOf } from '../src/features/alerts/openAlert';
import { alertSentence } from '../src/features/alerts/sentence';
import { lastMonths, problemWith } from '../src/features/papers/papers';
import { dayOf, lineOf, rangeDates } from '../src/features/reports/reports';
import { signOffTitle } from '../src/features/signOffs/text';
import { dueDate } from '../src/features/tasks/due';
import { initI18n } from '../src/shared/i18n';
import { typedAmount } from '../src/shared/lib/money';
import { cellText } from '../src/shared/lib/snapshot';
import { shownTabs } from '../src/shared/session/tabs';

describe('report dates', () => {
  const november = new Date(2026, 10, 15);
  const february = new Date(2027, 1, 3);
  it('keeps every range inside one financial year', () => {
    expect(rangeDates('thisYear', november)).toEqual({ dateFrom: '2026-04-01', dateTo: '2026-11-15' });
    expect(rangeDates('thisYear', february)).toEqual({ dateFrom: '2026-04-01', dateTo: '2027-02-03' });
    expect(rangeDates('lastYear', february)).toEqual({ dateFrom: '2025-04-01', dateTo: '2026-03-31' });
    expect(rangeDates('lastMonth', new Date(2027, 0, 31))).toEqual({ dateFrom: '2026-12-01', dateTo: '2026-12-31' });
    expect(rangeDates('thisMonth', november)).toEqual({ dateFrom: '2026-11-01', dateTo: '2026-11-15' });
  });
  it('knows the last day of a month and of a year', () => {
    expect(dayOf('lastMonth', new Date(2027, 2, 31))).toBe('2027-02-28');
    expect(dayOf('lastYear', february)).toBe('2026-03-31');
    expect(dayOf('today', november)).toBe('2026-11-15');
  });
});

describe('a report row on a phone', () => {
  const columns = [
    { key: 'party', label: 'Party', kind: 'text' },
    { key: 'gstin', label: 'GSTIN', kind: 'text' },
    { key: 'late', label: 'Late', kind: 'money' },
    { key: 'net', label: 'Net', kind: 'signed_money' },
  ] as const;
  it('shows the name and the last amount, and keeps the rest behind a press', () => {
    const line = lineOf(columns, { kind: 'data', depth: 0, cells: { party: 'Sharma', gstin: '', late: '10.00', net: '-5.00' } });
    expect(line).toEqual({ title: 'Sharma', amount: '-5.00', rest: [{ label: 'Late', value: '10.00' }] });
  });
  it('uses the last number when nothing is money', () => {
    const line = lineOf([{ key: 'item', label: 'Item', kind: 'text' }, { key: 'qty', label: 'Qty', kind: 'quantity' }], { kind: 'data', depth: 0, cells: { item: 'Bolt', qty: '4' } });
    expect(line).toEqual({ title: 'Bolt', amount: '4', rest: [] });
  });
});

describe('a trial balance row', () => {
  const columns = [
    { key: 'ledger', label: 'Ledger', kind: 'text' },
    { key: 'closingDr', label: 'Closing Dr', kind: 'money' },
    { key: 'closingCr', label: 'Closing Cr', kind: 'money' },
  ] as const;
  it('shows the side that has a figure', () => {
    expect(lineOf(columns, { kind: 'data', depth: 0, cells: { ledger: 'Cash', closingDr: '500.00', closingCr: '' } }).amount).toBe('500.00 Dr');
    expect(lineOf(columns, { kind: 'data', depth: 0, cells: { ledger: 'Loan', closingDr: '', closingCr: '900.00' } }).amount).toBe('900.00 Cr');
  });
});

describe('figures to approve', () => {
  beforeAll(() => initI18n('en'));
  it('names a year as people do, and a GST month by its name', () => {
    expect(signOffTitle({ kind: 'year_accounts', period: '2025-04-01', dateFrom: '2025-04-01', dateTo: '2026-03-31' }, 'en')).toBe('Accounts of 2025-26');
    expect(signOffTitle({ kind: 'year_accounts', period: '2025-01-01', dateFrom: '2025-01-01', dateTo: '2025-12-31' }, 'en')).toBe('Accounts of 2025');
    expect(signOffTitle({ kind: 'gstr1', period: '2026-11', dateFrom: '2026-11-01', dateTo: '2026-11-30' }, 'en')).toContain('Nov 2026');
  });
});

describe('a value of a document under review', () => {
  it('drops the zeros a rate comes with, and leaves words alone', () => {
    expect(cellText('number', 'gstRate', { value: '18.0000' }, 'sales_invoice')).toBe('18');
    expect(cellText('number', 'quantity', { value: '2.5000' }, 'sales_invoice')).toBe('2.5');
    expect(cellText('number', 'quantity', { value: '10 to 12' }, 'sales_invoice')).toBe('10 to 12');
  });
});

describe('sending papers', () => {
  const file = (name: string, size = 10) => ({ uri: `file:///${name}`, name, size });
  it('refuses what the server would refuse', () => {
    expect(problemWith([])?.key).toBe('send.pickFiles');
    expect(problemWith([file('a.PDF'), file('b.jpg')])).toBeNull();
    expect(problemWith([file('a.exe')])?.key).toBe('send.fileType');
    expect(problemWith([file('a.pdf', 0)])?.key).toBe('send.fileEmpty');
    expect(problemWith([file('a.pdf', 11 * 1024 * 1024)])?.key).toBe('send.fileTooLarge');
    expect(problemWith(Array.from({ length: 21 }, () => file('a.pdf')))?.key).toBe('send.fileCount');
  });
  it('offers months backwards over a new year', () => {
    expect(lastMonths(3, new Date(2027, 0, 31))).toEqual(['2027-01', '2026-12', '2026-11']);
  });
});

it('turns a due choice into a date', () => {
  const today = new Date(2026, 11, 31);
  expect([dueDate('today', today), dueDate('tomorrow', today), dueDate('month', today), dueDate('none', today)]).toEqual(['2026-12-31', '2027-01-01', '2026-12-31', null]);
});

describe('an amount typed by hand', () => {
  it('takes what people type, and nothing the server would refuse', () => {
    expect(typedAmount('12,500.50')).toBe('12500.50');
    expect(typedAmount(' 3 ')).toBe('3');
    for (const wrong of ['', '0', '0.00', '-5', '1.2.3', 'ten', '1e5']) expect(typedAmount(wrong)).toBeNull();
  });
});

describe('tabs', () => {
  const tabs = (kind: 'firm' | 'company' | 'platform', ...keys: string[]) => [...shownTabs(kind, (k) => keys.includes(k))];
  it('gives each kind of person their own five', () => {
    expect(tabs('company', 'portal.view', 'portal.create', 'sales.view')).toEqual(['index', 'papers', 'reports', 'bills', 'account']);
    expect(tabs('company', 'portal.view', 'portal.create', 'sales.view', 'accounting.create')).toEqual(['index', 'papers', 'approvals', 'bills', 'account']);
    expect(tabs('firm', 'portal.view', 'tasks.view')).toEqual(['index', 'papers', 'approvals', 'tasks', 'account']);
    expect(tabs('company')).toEqual(['index', 'approvals', 'account']);
    expect(tabs('platform', 'company.view', 'users.view', 'plans.view')).toEqual(['index', 'firms', 'users', 'plans', 'account']);
    expect(tabs('platform', 'company.view')).toEqual(['index', 'firms', 'account']);
  });
});

describe('alerts', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  beforeAll(() => initI18n('en'));
  it('has a full sentence for every kind the server sends', () => {
    const params = { documentType: 'sales_invoice', number: 'INV/1', party: 'Asha', ref: 'R-1', title: 'PAN card', count: 2, dueOn: '2026-12-05', returnType: 'gstr1', period: '2026-11', paperKind: 'expense' } as const;
    for (const kind of NOTIFICATION_KINDS) {
      const text = alertSentence({ kind: kind as NotificationKind, params }, 'en');
      expect(text).not.toBe('');
      expect(text).not.toMatch(/\{\{|undefined/);
    }
  });
  it('opens the matching screen, and says so when there is none', () => {
    const to = (link: NotificationLink) => screenOf(link);
    expect(to({ to: 'signOff', companyId: id, signOffId: id })).toEqual({ pathname: '/sign-off/[id]', params: { id } });
    expect(to({ to: 'practiceReview', firmId: id, companyId: id, itemId: id })).toEqual({ pathname: '/approval/[id]', params: { id, companyId: id } });
    expect(to({ to: 'document', companyId: id, documentType: 'expense', documentId: id })).toBeNull();
    expect(to({ to: 'gst', companyId: id })).toBeNull();
  });
});
