import { DEFAULT_BOOK_IMPORT_MAPPING } from '@books/shared';
import { describe, expect, it } from 'vitest';

import { answersLeft, draftFrom, missingSheetFields, withColumn, withHeaderRow, withSheetKind } from './draft.js';
import { checkBookFiles } from './files.js';
import { currentStep, needsAnswers, problemCount } from './steps.js';
import { testAnalysis, testImport, testSheet } from '../testing/fixtures.js';

const file = (name: string, size = 10) => ({ name, size });

describe('checkBookFiles', () => {
  it('accepts the two Tally files, or spreadsheets, together', () => {
    expect(checkBookFiles([file('Master.xml'), file('DayBook.XML')])).toBeNull();
    expect(checkBookFiles([file('accounts.xlsx'), file('entries.csv')])).toBeNull();
  });

  it('refuses other types, a mix, too many files and files over the limit', () => {
    expect(checkBookFiles([file('books.pdf')])).toEqual({ code: 'type' });
    expect(checkBookFiles([file('Master.xml'), file('entries.csv')])).toEqual({ code: 'mixed' });
    expect(checkBookFiles(Array.from({ length: 6 }, (_, i) => file(`${i}.xml`)))).toEqual({ code: 'count', max: 5 });
    expect(checkBookFiles([file('big.xlsx', 11 * 1024 * 1024)])).toEqual({ code: 'size', name: 'big.xlsx', maxMb: 10 });
    // The same size is fine for Tally, whose files are much larger.
    expect(checkBookFiles([file('big.xml', 11 * 1024 * 1024)])).toBeNull();
  });
});

describe('steps', () => {
  it('asks only for blockers that are questions', () => {
    expect(needsAnswers(testAnalysis({ blockers: ['GROUPS_NEED_MATCHING'] }))).toBe(true);
    expect(needsAnswers(testAnalysis({ blockers: ['OPENINGS_LOCKED'] }))).toBe(false);
    expect(needsAnswers(null)).toBe(false);
  });

  it('places the person on the right step', () => {
    expect(currentStep('reading', null)).toBe('upload');
    expect(currentStep('ready', testAnalysis({ blockers: ['ACCOUNTS_NEED_MATCHING'] }))).toBe('match');
    expect(currentStep('ready', testAnalysis())).toBe('check');
    expect(currentStep('importing', testAnalysis())).toBe('done');
  });

  it('adds up problems over every kind of row', () => {
    const analysis = testAnalysis();
    analysis.counts.account.errors = 2;
    analysis.counts.entry.errors = 3;
    expect(problemCount(analysis)).toBe(5);
  });
});

describe('answers draft', () => {
  it('keeps earlier answers and what the server already chose', () => {
    const view = testImport({
      mapping: { ...DEFAULT_BOOK_IMPORT_MAPPING, groups: { 'old group': 'fixed_assets' } },
      analysis: testAnalysis({ groupsToMatch: [{ key: 'staff', name: 'Staff', count: 1, chosen: 'indirect_expenses' }, { key: 'misc', name: 'Misc', count: 2, chosen: null }] }),
    });
    const draft = draftFrom(view);
    expect(draft.groups).toEqual({ 'old group': 'fixed_assets', staff: 'indirect_expenses' });
    expect(answersLeft(view, draft)).toBe(1);
    expect(answersLeft(view, { ...draft, groups: { ...draft.groups, misc: 'suspense' } })).toBe(0);
  });

  it('gives a column to one field only, and clears it again', () => {
    const sheet = { sheet: '0:Sheet1', kind: 'accounts' as const, headerRow: 1, columns: { name: 0, group: 1 } };
    expect(withColumn(sheet, 'name', 1).columns).toEqual({ name: 1 });
    expect(withColumn(sheet, 'group', null).columns).toEqual({ name: 0 });
  });

  it('forgets the columns when the title row or the kind changes, so the server recognises them again', () => {
    const sheet = { sheet: '0:Sheet1', kind: 'accounts' as const, headerRow: 1, columns: { name: 0 } };
    expect(withHeaderRow(sheet, 3)).toEqual({ ...sheet, headerRow: 3, columns: {} });
    expect(withSheetKind(sheet, 'items')).toEqual({ ...sheet, kind: 'items', columns: {} });
  });

  it('needs debit and credit for entries unless there is one amount column', () => {
    const entries = { sheet: '0:Sheet1', kind: 'entries' as const, headerRow: 1 };
    expect(missingSheetFields({ ...entries, columns: { date: 0, account: 1 } })).toEqual(['debit', 'credit']);
    expect(missingSheetFields({ ...entries, columns: { date: 0, account: 1, amount: 2 } })).toEqual([]);
  });

  it('counts an incomplete sheet, and a file where every sheet is skipped, as a question', () => {
    const view = testImport({ source: 'spreadsheet', analysis: testAnalysis({ sheets: [testSheet({ columns: { name: 0 } })] }) });
    const draft = draftFrom(view);
    expect(answersLeft(view, draft)).toBe(1);
    expect(answersLeft(view, { ...draft, sheets: draft.sheets.map((s) => withSheetKind(s, 'skip')) })).toBe(1);
  });
});
