import { DEFAULT_BOOK_IMPORT_MAPPING } from '@books/shared';
import type { BookImportAnalysis, BookImportSheetView, BookImportView } from '@books/shared';

/** Test-only builders. Nothing outside `*.test.ts(x)` imports this. */
const none = () => ({ total: 0, create: 0, match: 0, errors: 0, warnings: 0 });

export function testAnalysis(over: Partial<BookImportAnalysis> = {}): BookImportAnalysis {
  return {
    companyName: 'Asha Traders',
    counts: { group: none(), account: { ...none(), total: 12, create: 10, match: 2 }, item: none(), entry: { ...none(), total: 40, create: 40 } },
    entriesByType: [{ type: 'sales', count: 40, total: '118000.00' }],
    firstDate: '2025-04-03',
    lastDate: '2026-03-30',
    openingDate: '2025-04-01',
    openingDebit: '50000.00',
    openingCredit: '50000.00',
    openingStock: '0.00',
    entryTotal: '118000.00',
    groupsToMatch: [],
    accountsToMatch: [],
    voucherTypesToMatch: [],
    sheets: [],
    blockers: [],
    notices: [],
    ...over,
  };
}

export function testSheet(over: Partial<BookImportSheetView> = {}): BookImportSheetView {
  return {
    sheet: '0:Sheet1',
    fileName: 'accounts.xlsx',
    sheetName: 'Sheet1',
    kind: 'accounts',
    headerRow: 1,
    columns: { name: 0, group: 1 },
    headers: ['Party', 'Under'],
    sample: [['Asha', 'Sundry Debtors']],
    rowCount: 1,
    missing: [],
    ...over,
  };
}

export const TEST_IMPORT_ID = '0b7c0a52-6d0c-4a83-9f0e-1f2f3a4b5c6d';

export function testImport(over: Partial<BookImportView> = {}): BookImportView {
  return {
    id: TEST_IMPORT_ID,
    purpose: 'books',
    source: 'tally_xml',
    status: 'ready',
    version: 3,
    files: [{ name: 'Master.xml', sizeBytes: 1000 }],
    mapping: DEFAULT_BOOK_IMPORT_MAPPING,
    analysis: testAnalysis(),
    errorCode: null,
    errorParams: null,
    progressDone: 0,
    progressTotal: 0,
    result: null,
    createdBy: { id: '1b7c0a52-6d0c-4a83-9f0e-1f2f3a4b5c6d', name: 'Demo User' },
    createdAt: '2026-04-02T06:00:00.000Z',
    completedAt: null,
    undoneAt: null,
    ...over,
  };
}
