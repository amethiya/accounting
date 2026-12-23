import { describe, expect, it } from 'vitest';

import { isFileFolder, isStoreFolder, isViewable } from './fileRules.js';
import { fileParentRoute } from './parentRoute.js';

describe('file rules', () => {
  it('opens PDFs and images in the browser and downloads the rest', () => {
    expect(isViewable('application/pdf')).toBe(true);
    expect(isViewable('image/png')).toBe(true);
    expect(isViewable('text/csv')).toBe(false);
    expect(isViewable('text/html')).toBe(false);
  });

  it('accepts only known folders from the address bar, and tells own folders from automatic ones', () => {
    expect(isFileFolder('loans')).toBe(true);
    expect(isFileFolder('nope')).toBe(false);
    expect(isFileFolder(undefined)).toBe(false);
    expect(isStoreFolder('loans')).toBe(true);
    expect(isStoreFolder('bank_statements')).toBe(false);
  });

  it.each([
    ['purchase_bill', '/purchase/bills/x'],
    ['purchase_order', '/purchase/orders/x'],
    ['debit_note', '/purchase/debit-notes/x'],
    ['expense', '/expenses/x'],
    ['expense_receipt', '/expenses/receipts?focus=x'],
    ['statement_upload', '/statement/uploads'],
    ['gst_2b_upload', '/gst/gstr2b'],
    ['client_request', '/requests/x'],
    ['something_new', null],
  ])('links a %s to its own page', (type, route) => {
    expect(fileParentRoute({ type, id: 'x', label: null })).toBe(route);
  });
});
