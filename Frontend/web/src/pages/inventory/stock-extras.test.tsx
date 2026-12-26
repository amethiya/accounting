import type { StockCountDetail, StockCountLineView } from '@books/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BarcodesPage } from './BarcodesPage.js';
import { InventoryLayout } from './InventoryLayout.js';
import { PackingPage } from './PackingPage.js';
import { StockCountPage } from './StockCountPage.js';
import { StockCountsPage } from './StockCountsPage.js';
import { EditItemValuationMethod } from '../../features/edit-item-valuation-method/index.js';
import { featuresOn } from '../../shared/testing/featureSwitches.js';
import { onePage, refusal, renderModulePage, testItem } from '../../shared/testing/moduleTestUtils.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const all = ['inventory.view', 'inventory.create', 'inventory.edit', 'masters.view', 'settings.edit', 'company.view'];
afterEach(() => vi.unstubAllGlobals());

const line = (n: number, name: string, over: Partial<StockCountLineView> = {}): StockCountLineView => ({
  id: id(n), item: { id: id(n + 100), name, code: null, barcode: null, unit: 'PCS', groupName: null }, book: '10', counted: null, difference: null, note: null, ...over,
});
const sheet = (over: Partial<StockCountDetail> = {}): StockCountDetail => {
  const lines = over.lines ?? [line(1, 'Pen'), line(2, 'Book')];
  return {
    id: id(9), date: '2026-12-26', godown: { id: id(5), name: 'Main' }, status: 'open', note: null, items: lines.length, counted: lines.filter((l) => l.counted !== null).length,
    createdBy: 'Asha', createdAt: '2026-12-26T05:00:00.000Z', version: 1, adjustment: null, ...over, lines,
  };
};
const at = { path: `/inventory/counts/${id(9)}`, route: '/inventory/counts/:id', permissions: all };
const url = `/inventory/counts/${id(9)}`;
const base = { 'GET /settings/document-defaults': featuresOn('inventory'), 'GET /masters/items': onePage([]) };

describe('a counting sheet', () => {
  it('hides what the books say until asked, and saves a line when the person moves on', async () => {
    const view = await renderModulePage(<StockCountPage />, {
      ...at,
      api: { ...base, [`GET ${url}`]: sheet(), [`PATCH ${url}/lines`]: sheet({ version: 2, lines: [line(1, 'Pen', { counted: '8', difference: '-2' }), line(2, 'Book')] }) },
    });
    const user = userEvent.setup();
    const pen = await screen.findByRole('textbox', { name: 'Counted: Pen' });
    expect(screen.queryByText('In the books')).not.toBeInTheDocument();
    await user.type(pen, '8{Enter}');
    expect(screen.getByRole('textbox', { name: 'Counted: Book' })).toHaveFocus();
    await waitFor(() => expect(view.sent()[0]?.body).toEqual({ version: 1, lines: [{ id: id(1), counted: '8', note: null }] }));
    expect(await screen.findByText('1 of 2 items counted')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox'));
    expect(await screen.findByText('-2')).toBeInTheDocument();
  });

  it('reads the sheet again and saves once more when someone else counted meanwhile', async () => {
    let tries = 0;
    let read = 0;
    const view = await renderModulePage(<StockCountPage />, {
      ...at,
      api: {
        ...base,
        [`GET ${url}`]: () => sheet({ version: (read += 1) === 1 ? 1 : 7 }),
        [`PATCH ${url}/lines`]: () => ((tries += 1) === 1 ? refusal(409, 'CONFLICT', 'VERSION_CONFLICT') : sheet({ version: 8, lines: [line(1, 'Pen', { counted: '8', difference: '-2' }), line(2, 'Book')] })),
      },
    });
    await userEvent.setup().type(await screen.findByRole('textbox', { name: 'Counted: Pen' }), '8{Enter}');
    await waitFor(() => expect(view.sent().map((r) => (r.body as { version: number }).version)).toEqual([1, 7]));
    expect(await screen.findByText('1 of 2 items counted')).toBeInTheDocument();
  });

  it('says how many items are left before it is finished', async () => {
    const view = await renderModulePage(<StockCountPage />, { ...at, api: { ...base, [`GET ${url}`]: sheet(), [`POST ${url}/finish`]: sheet({ status: 'done', version: 2 }) } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Finish counting' }));
    const question = within(await screen.findByRole('alertdialog'));
    expect(question.getByText(/2 items are not counted yet/)).toBeInTheDocument();
    await user.click(question.getByRole('button', { name: 'Finish counting' }));
    await waitFor(() => expect(view.sent()[0]).toMatchObject({ path: `${url}/finish`, body: { version: 1 } }));
  });

  it('when finished points at the adjustment that still has to be posted', async () => {
    await renderModulePage(<StockCountPage />, { ...at, api: { ...base, [`GET ${url}`]: sheet({ status: 'done', adjustment: { id: id(30), number: null, status: 'draft' } }) } });
    expect(await screen.findByRole('link', { name: 'Open the stock adjustment' })).toHaveAttribute('href', `/inventory/adjustments/${id(30)}`);
    expect(screen.queryByRole('button', { name: 'Finish counting' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Counted: Pen' })).not.toBeInTheDocument();
  });

  it('is started from the list', async () => {
    const view = await renderModulePage(<StockCountsPage />, {
      permissions: all,
      api: { ...base, 'GET /inventory/counts': onePage([]), 'GET /inventory/summary': { inventoryEnabled: true, multiGodown: false }, 'GET /masters/item-groups': onePage([]), 'POST /inventory/counts': sheet() },
    });
    const user = userEvent.setup();
    await user.click((await screen.findAllByRole('button', { name: 'New counting sheet' }))[0]!);
    const form = within(await screen.findByRole('dialog'));
    await user.click(form.getByRole('radio', { name: /Only items the books say/ }));
    await user.click(form.getByRole('button', { name: 'Start counting' }));
    await waitFor(() => expect(view.sent()[0]).toMatchObject({ path: '/inventory/counts', body: { fill: 'in_stock', godownId: null, groupId: null } }));
  });
});

describe('barcode labels', () => {
  it('gives a number to an item without one, then prints as many labels as asked', async () => {
    const chair = testItem(id(40), 'Chair', { saleRate: '1500.0000' });
    const view = await renderModulePage(<BarcodesPage />, {
      permissions: all,
      api: {
        ...base, 'GET /settings/document-defaults': featuresOn('inventory', 'barcodes'), 'GET /masters/items': onePage([chair]), [`GET /masters/items/${id(40)}`]: chair, 'GET /masters/item-groups': onePage([]), 'GET /masters/tax-rates': onePage([]),
        'POST /inventory/barcodes/numbers': { items: [{ id: id(40), barcode: '2900000000018' }] },
      },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('combobox', { name: 'Add an item' }));
    await user.click(await screen.findByRole('option', { name: /Chair/ }));
    await user.click(await screen.findByRole('button', { name: 'Give them numbers' }));
    await waitFor(() => expect(view.sent()[0]?.body).toEqual({ itemIds: [id(40)] }));
    const copies = await screen.findByRole('textbox', { name: 'How many labels: Chair' });
    await user.clear(copies);
    await user.type(copies, '3');
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    await user.click(await screen.findByRole('button', { name: 'Print 3 labels' }));
    expect(print).toHaveBeenCalled();
    expect(document.querySelectorAll('[data-print-only] svg[aria-label="2900000000018"]')).toHaveLength(3);
  });
});

describe('packing material', () => {
  it('is set up for an item and saved', async () => {
    const setup = { item: { id: id(40), name: 'Chair', code: null, unit: 'NOS' }, materials: [{ material: { id: id(41), name: 'Carton', code: null, unit: 'NOS' }, quantity: '1.0000', perQuantity: '2.0000', roundUp: true }] };
    const view = await renderModulePage(<PackingPage />, {
      permissions: all,
      api: { ...base, 'GET /inventory/packing': onePage([setup]), [`GET /inventory/packing/items/${id(40)}`]: setup, [`PUT /inventory/packing/items/${id(40)}`]: setup },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByText('1 Carton for every 2 NOS'));
    const box = within(await screen.findByRole('dialog'));
    const per = await box.findByRole('textbox', { name: /For every/ });
    await user.clear(per);
    await user.type(per, '4');
    await user.click(box.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(view.sent()[0]?.body).toEqual({ materials: [{ materialItemId: id(41), quantity: '1', perQuantity: '4', roundUp: true }] }));
  });
});

describe('the value method of one item', () => {
  const chair = { id: id(40), name: 'Chair' };
  const year = { financialYearId: id(50), label: '2026-27', companyMethod: 'weighted_average', method: 'weighted_average', own: null, changeable: true, lockedReason: null };
  const path = `/inventory/items/${id(40)}/valuation-methods`;
  it('asks before it changes the value of the stock', async () => {
    const view = await renderModulePage(<EditItemValuationMethod itemId={id(40)} />, { permissions: all, api: { ...base, [`GET ${path}`]: { item: chair, years: [year] }, [`PUT ${path}/${id(50)}`]: { item: chair, years: [{ ...year, own: 'fifo', method: 'fifo' }] } } });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('combobox', { name: /2026-27/ }));
    await user.click(await screen.findByRole('option', { name: /FIFO|First in/ }));
    expect(view.sent()).toHaveLength(0);
    const buttons = within(await screen.findByRole('alertdialog')).getAllByRole('button');
    await user.click(buttons[buttons.length - 1]!);
    await waitFor(() => expect(view.sent()[0]?.body).toEqual({ method: 'fifo' }));
  });
  it('is locked for a year in which the item already moved', async () => {
    await renderModulePage(<EditItemValuationMethod itemId={id(40)} />, { permissions: all, api: { ...base, [`GET ${path}`]: { item: chair, years: [{ ...year, changeable: false, lockedReason: 'has_movements' }] } } });
    expect(await screen.findByRole('combobox', { name: /2026-27/ })).toBeDisabled();
  });
});

describe('a feature that is switched off', () => {
  it.each(['barcodes', 'packing'])('sends a link to %s to the stock list', async (page) => {
    await renderModulePage(<InventoryLayout />, { permissions: all, path: `/inventory/${page}`, api: { ...base, 'GET /inventory/summary': { inventoryEnabled: true, multiGodown: false } } });
    expect(await screen.findByTestId('elsewhere')).toBeInTheDocument();
  });
});
