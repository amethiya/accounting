import type { Gstr1SectionResponse } from '@books/shared';
import { render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, expect, it } from 'vitest';

import { Gstr1SectionTable } from './index.js';
import { i18n, initI18n } from '../../shared/i18n/index.js';
import { GST_NAMESPACES } from '../../shared/i18n/useAppTranslation.js';
import { TestProviders } from '../../shared/testing/renderTestUtils.js';
import { TEST_BRAND } from '../../shared/testing/testBrand.js';

/** T-5702: online shops in GSTR-1. */
const heads = { taxable: '1000.00', igst: '180.00', cgst: '0.00', sgst: '0.00', cess: '0.00' };
const show = (section: string, rows: unknown[]) =>
  render(
    <I18nextProvider i18n={i18n}>
      <TestProviders>
        <MemoryRouter>
          <Gstr1SectionTable data={{ section, rows, total: rows.length, page: 1, pageSize: 50, totals: { section, documentCount: 1, invoiceValue: '1180.00', ...heads } } as unknown as Gstr1SectionResponse} loading={false} periodLabel="June 2026" />
        </MemoryRouter>
      </TestProviders>
    </I18nextProvider>,
  );

beforeAll(async () => {
  await initI18n({ brand: TEST_BRAND });
  await i18n.loadNamespaces([...GST_NAMESPACES]);
});

it('lists each shop by its GSTIN, and asks for one that is missing', () => {
  show('eco', [{ shopId: 'a', shopName: 'Amazon', shopGstin: '29AABCA1234F1C5', ...heads }, { shopId: 'b', shopName: 'Meesho', shopGstin: null, ...heads }]);
  expect(screen.getAllByText('29AABCA1234F1C5').length).toBeGreaterThan(0);
  expect(screen.getAllByRole('link', { name: 'Add its GSTIN' })[0]).toHaveAttribute('href', '/online-sales');
});

it('links an invoice of the company, not one of a shop', () => {
  const doc = { documentType: 'sales_invoice', date: '2026-06-02', counterpartyName: 'Meena', counterpartyGstin: null, placeOfSupply: '29', invoiceValue: '1180.00', items: [], ...heads };
  show('b2cl', [{ ...doc, documentId: 'own', number: 'INV-1' }, { ...doc, documentId: 'shop', number: 'BOM7-1', viaShop: true }]);
  expect(screen.getAllByRole('link', { name: 'INV-1' }).length).toBeGreaterThan(0);
  expect(screen.getAllByText('BOM7-1').length).toBeGreaterThan(0);
  expect(screen.queryByRole('link', { name: 'BOM7-1' })).not.toBeInTheDocument();
});
