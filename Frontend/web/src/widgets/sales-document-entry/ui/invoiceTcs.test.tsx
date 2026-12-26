import type { SalesDocumentDetail } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SalesDocumentEntry } from './SalesDocumentEntry.js';
import { renderModulePage } from '../../../shared/testing/moduleTestUtils.js';
import { testProforma, testSalesDefaults } from '../../../shared/testing/salesFixtures.js';

/** T-6707: TCS chosen on the invoice form. */
const draft: SalesDocumentDetail = { ...testProforma, docType: 'sales_invoice', status: 'draft', number: null, derivedStatus: null, tcs: null };
const taxRate = (id: string, rate: string) => ({ id, isSystem: true, name: `GST ${rate}%`, rate, cessRate: '0', status: 'active', createdAt: draft.createdAt, updatedAt: draft.createdAt });
const rates = { data: [taxRate(draft.lines[0]!.taxRate.id, '18'), taxRate(draft.lines[1]!.taxRate.id, '12')], page: 1, pageSize: 200, total: 2, totalPages: 1 };
const option = { code: 'SCRAP', name: 'Scrap', rate: '2', noPan: false, usual: false };
const PERMS = ['sales.view', 'sales.create', 'sales.edit'];
const api = (items: object[]) => ({
  'GET /sales/defaults': testSalesDefaults,
  'GET /masters/tax-rates': rates,
  'GET /sales/tcs-options': { items },
  [`PUT /sales/invoices/${draft.id}`]: { document: draft, warnings: [] },
});
const open = (items: object[], doc = draft) =>
  renderModulePage(<SalesDocumentEntry mode="edit" doc={doc} onDone={vi.fn()} onCancel={vi.fn()} />, { permissions: PERMS, api: api(items) });
afterEach(() => vi.unstubAllGlobals());

describe('TCS on the invoice form', () => {
  it('adds TCS on top of the bill and sends the chosen kind of sale', async () => {
    const page = await open([option]);
    const user = userEvent.setup();
    expect(await screen.findByTestId('total-grandTotal')).toHaveTextContent('10,440.00');
    await user.click(await screen.findByRole('button', { name: /More details/ }));
    await user.click(await screen.findByLabelText('Tax collected at source (TCS)'));
    await user.click(await screen.findByRole('option', { name: 'Scrap (2%)' }));
    expect(screen.getByTestId('total-tcs')).toHaveTextContent('209.00');
    expect(screen.getByTestId('total-grandTotal')).toHaveTextContent('10,649.00');
    await user.click(screen.getByLabelText('Notes'));
    await user.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() => expect(page.sent()[0]?.body).toMatchObject({ tcsSectionCode: 'SCRAP' }));
  });

  it('opens the section by itself for a customer who usually pays TCS, and says why the rate is high', async () => {
    await open([{ ...option, rate: '5', noPan: true, usual: true }], { ...draft, tcs: { sectionCode: 'SCRAP', rate: '5', base: '10440.00', amount: '522.00' } });
    expect(await screen.findByText(/has no PAN, so the higher rate applies/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /More details/ })).toHaveAttribute('aria-expanded', 'true');
    expect(within(screen.getByTestId('total-tcs')).getByText('TCS at 5%')).toBeInTheDocument();
  });

  it('does not show the field when no kind of sale carries TCS on that date', async () => {
    await open([]);
    await screen.findByTestId('total-grandTotal');
    expect(screen.queryByLabelText('Tax collected at source (TCS)')).not.toBeInTheDocument();
  });
});
