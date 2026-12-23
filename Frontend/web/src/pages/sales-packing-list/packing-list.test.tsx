import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { newBox, progressOf, toBody, toDrafts, totalsOf } from './packing-draft.js';
import { SalesPackingListPage } from './SalesPackingListPage.js';
import { refusal, renderModulePage } from '../../shared/testing/moduleTestUtils.js';
import { testPackingList as list } from '../../shared/testing/salesFixtures.js';

const PATH = `/sales/documents/${list.document.id}/packing-list`;
const empty = { ...list, version: 0, notes: null, boxes: [], lines: list.lines.map((l) => ({ ...l, packed: '0', remaining: l.quantity })) };
const show = (view: unknown, permissions = ['sales.view', 'sales.edit', 'sales.print'], over: Record<string, unknown> = {}) =>
  renderModulePage(<SalesPackingListPage />, { permissions, path: PATH, route: '/sales/documents/:id/packing-list', api: { [`GET ${PATH}`]: view, [`PUT ${PATH}`]: list, ...over } });
afterEach(() => vi.unstubAllGlobals());

describe('packing draft', () => {
  it('counts every box of a row, and says when a line is over or under', () => {
    const boxes = toDrafts(list.boxes);
    expect(progressOf(list.lines, boxes).map((l) => l.state)).toEqual(['done', 'done']);
    boxes[0] = { ...boxes[0]!, boxTo: '3' };
    expect(progressOf(list.lines, boxes)[0]).toMatchObject({ state: 'open', packed: '30', remaining: '10' });
    boxes[0] = { ...boxes[0], items: [{ lineId: list.lines[0]!.lineId, quantity: '20' }] };
    expect(progressOf(list.lines, boxes)[0]).toMatchObject({ state: 'over', packed: '60' });
  });
  it('adds up the same totals as the server', () => {
    expect(totalsOf(toDrafts(list.boxes))).toEqual(list.totals);
  });
  it('numbers a new box after the last one and sends blanks as empty', () => {
    const drafts = toDrafts(list.boxes);
    const box = newBox(drafts, [{ lineId: list.lines[0]!.lineId, quantity: '1' }]);
    expect(box).toMatchObject({ boxFrom: '6', boxTo: '6', packageType: 'carton' });
    expect(toBody([box], ' ', 1)).toMatchObject({ notes: null, boxes: [{ boxFrom: 6, netWeightKg: null, marks: null }] });
  });
});

describe('packing list page', () => {
  it('puts everything left in one box and saves it', async () => {
    const page = await show(empty);
    const user = userEvent.setup();
    await user.click((await screen.findAllByRole('button', { name: 'Put everything left in one box' }))[0]!);
    expect(await screen.findByText('All 40 NOS packed')).toBeInTheDocument();
    expect(screen.getByText('All 10 NOS packed')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save packing list' }));
    await waitFor(() => expect(page.sent()).toHaveLength(1));
    expect(page.sent()[0]?.body).toMatchObject({
      expectedVersion: 0,
      boxes: [{ boxFrom: 1, boxTo: 1, items: list.lines.map((l) => ({ lineId: l.lineId, quantity: l.quantity })) }],
    });
  });
  it('shows what is wrong and sends nothing when a box number runs backwards', async () => {
    const page = await show(list);
    const user = userEvent.setup();
    const to = (await screen.findAllByLabelText(/^To box no/))[0]!;
    await user.clear(to);
    await user.type(to, '0');
    await user.click(screen.getByRole('button', { name: 'Save packing list' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(page.sent()).toHaveLength(0);
  });
  it("shows the server's refusal in words", async () => {
    await show(list, undefined, { [`PUT ${PATH}`]: refusal(422, 'VALIDATION_FAILED', 'SALES_PACKING_EXCEEDS_QUANTITY', { params: { lineNo: 1, quantity: '40', packed: '50' } }) });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/^Notes/), '.');
    await user.click(screen.getByRole('button', { name: 'Save packing list' }));
    expect(await screen.findByText('Line 1 has a quantity of 40, but 50 is packed.')).toBeInTheDocument();
  });
  it('asks to save before downloading a changed list', async () => {
    await show(list);
    const user = userEvent.setup();
    const download = await screen.findByRole('button', { name: 'Download PDF' });
    expect(download).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Remove Box 5' }));
    expect(download).toBeDisabled();
  });
  it('is read only without the edit permission', async () => {
    await show(list, ['sales.view']);
    expect((await screen.findAllByLabelText(/^From box no/))[0]).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save packing list' })).not.toBeInTheDocument();
    expect(within(document.body).queryByRole('button', { name: 'Add box' })).not.toBeInTheDocument();
  });
});
