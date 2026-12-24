import type { SalesDocumentDetail } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SalesProformaPage } from './SalesDocumentsPages.js';
import { ConvertSalesDocumentActions } from '../../features/convert-sales-document/index.js';
import { renderModulePage } from '../../shared/testing/moduleTestUtils.js';
import { testProforma as doc, testSalesDefaults } from '../../shared/testing/salesFixtures.js';

const ALL = ['sales.view', 'sales.create', 'sales.edit', 'sales.print'];
const quotation: SalesDocumentDetail = { ...doc, docType: 'quotation', number: 'QT/1' };
const withProforma = (on: boolean) => ({ ...testSalesDefaults, features: { ...testSalesDefaults.features, proformaInvoices: on } });
afterEach(() => vi.unstubAllGlobals());

describe('proforma invoice', () => {
  it('shows the document with its packing list, and makes only an invoice from it', async () => {
    await renderModulePage(<SalesProformaPage />, { permissions: ALL, path: `/sales/proformas/${doc.id}`, route: '/sales/proformas/:id', api: { [`GET /sales/proformas/${doc.id}`]: doc, 'GET /sales/defaults': testSalesDefaults } });
    expect(await screen.findByRole('link', { name: 'Packing list' })).toHaveAttribute('href', `/sales/documents/${doc.id}/packing-list`);
    expect(await screen.findByRole('button', { name: 'Create invoice' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /sales order/i })).not.toBeInTheDocument();
  });
  it('has no packing list while it is a draft', async () => {
    await renderModulePage(<SalesProformaPage />, { permissions: ALL, path: `/sales/proformas/${doc.id}`, route: '/sales/proformas/:id', api: { [`GET /sales/proformas/${doc.id}`]: { ...doc, status: 'draft', number: null }, 'GET /sales/defaults': testSalesDefaults } });
    await screen.findAllByText('Sharma Traders');
    expect(screen.queryByRole('link', { name: 'Packing list' })).not.toBeInTheDocument();
  });
});

describe('a quotation turned into a proforma', () => {
  it('sends the lines to carry over', async () => {
    const onConverted = vi.fn();
    const page = await renderModulePage(<ConvertSalesDocumentActions doc={quotation} onConverted={onConverted} />, {
      permissions: ALL,
      api: { 'GET /sales/defaults': withProforma(true), 'GET /sales/conversions/candidates': { sources: [{ id: doc.id, docType: 'quotation', number: 'QT/1', date: doc.date, lines: doc.lines.map((l) => ({ lineId: l.id, lineNo: l.lineNo, item: { id: l.item.id, name: l.item.name }, quantity: '40', remaining: '40' })) }] }, 'POST /sales/conversions': { document: { ...doc, status: 'draft', number: null }, warnings: [] } },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Create proforma invoice' }));
    const dialog = within(await screen.findByRole('dialog'));
    const create = dialog.getByRole('button', { name: 'Create proforma invoice' });
    await waitFor(() => expect(create).toBeEnabled());
    await user.click(create);
    await waitFor(() => expect(page.sent()).toHaveLength(1));
    expect(page.sent()[0]?.body).toMatchObject({ targetType: 'proforma_invoice', sources: [{ documentId: doc.id, lines: quotation.lines.map((l) => ({ lineId: l.id })) }] });
    await waitFor(() => expect(onConverted).toHaveBeenCalled());
  });
  it('is not offered when proforma invoices are switched off', async () => {
    await renderModulePage(<ConvertSalesDocumentActions doc={quotation} onConverted={vi.fn()} />, { permissions: ALL, api: { 'GET /sales/defaults': withProforma(false) } });
    expect(await screen.findByRole('button', { name: 'Convert to invoice' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create proforma invoice' })).not.toBeInTheDocument();
  });
});
