import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NoticesCard, PracticeNoticesCard, SmallSuppliersCard, TaxDeductedCard } from './WatchCards.js';
import * as notices from '../../shared/api/notices.js';
import * as suppliers from '../../shared/api/small-suppliers.js';
import * as tds from '../../shared/api/tds.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { renderPage } from '../../shared/testing/renderPage.js';
import { resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';

const COMPANY = '11111111-1111-4111-8111-111111111111';
const FIRM = '22222222-2222-4222-8222-222222222222';
const getNotices = vi.spyOn(notices, 'getNoticeSummary');
const listForFirm = vi.spyOn(notices, 'listPracticeNotices');
const getSuppliers = vi.spyOn(suppliers, 'getSmallSupplierSummary');
const getTds = vi.spyOn(tds, 'getTdsDue');
const none = { count: 0, amount: '0.00' };

const signIn = (permissions: string[]) => useSessionStore.setState({ status: 'authenticated', activeCompanyId: COMPANY, contextStatus: 'ready', permissions });

beforeEach(() => {
  resetSessionForTest();
  signIn(['gst.view', 'purchase.view']);
  for (const spy of [getNotices, listForFirm, getSuppliers, getTds]) spy.mockReset();
});

describe('the cards to keep an eye on', () => {
  it('counts the notices to reply to and links to them', async () => {
    getNotices.mockResolvedValue({ open: 3, late: 1, soon: 2, demand: '125000.00' });
    await renderPage(<NoticesCard />, '/', '/');
    expect(await screen.findByText('₹1,25,000.00')).toBeInTheDocument();
    expect(screen.getByText('Reply is late').nextElementSibling).toHaveTextContent('1');
    expect(screen.getByRole('link', { name: 'Open tax notices' })).toHaveAttribute('href', '/notices');
  });

  it("shows an accounting firm the notices of all its clients", async () => {
    listForFirm.mockResolvedValue({ data: [], total: 0, page: 1, pageSize: 1, summary: { open: 7, late: 0, soon: 0, demand: '0.00' } } as never);
    await renderPage(<PracticeNoticesCard firmId={FIRM} />, '/', '/');
    expect(await screen.findByText('7')).toBeInTheDocument();
    expect(listForFirm.mock.calls[0]![0]).toBe(FIRM);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/practice/notices');
  });

  it('shows what is owed to small suppliers', async () => {
    getSuppliers.mockResolvedValue({ today: '2026-12-23', late: { count: 2, amount: '45000.00' }, soon: none, byYearEnd: { count: 5, amount: '90000.00' }, yearEnd: '2027-03-31', notAsked: 4 });
    await renderPage(<SmallSuppliersCard />, '/', '/');
    expect(await screen.findByText('₹45,000.00')).toHaveClass('text-danger');
    expect(screen.getByText('2 bills')).toBeInTheDocument();
    expect(screen.getByText('To pay before 31-03-2027')).toBeInTheDocument();
  });

  it('adds up TDS and TCS to pay, with the date and what is late', async () => {
    signIn(['tds.view']);
    const kind = { payBy: null, owed: '0.00', lateTax: '0.00', interest: '0.00', toRecord: 0, returnDueOn: '2027-01-31' };
    getTds.mockResolvedValue({
      today: '2026-12-23',
      kinds: [
        { ...kind, kind: 'tds', form: '140', owed: '10000.00', payBy: '2026-12-07', lateTax: '4000.00', interest: '120.00', toRecord: 2 },
        { ...kind, kind: 'tcs', form: '143', owed: '2360.00', payBy: '2027-01-07' },
      ],
    });
    await renderPage(<TaxDeductedCard />, '/', '/');
    expect(await screen.findByText('₹12,360.00')).toBeInTheDocument();
    expect(screen.getByText('TDS ₹10,000.00, TCS ₹2,360.00')).toBeInTheDocument();
    expect(screen.getByText('07-12-2026')).toHaveClass('text-danger');
    expect(screen.getByText('₹120.00 interest if paid today')).toBeInTheDocument();
    expect(screen.getByText('Next statement by 31-01-2027')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open TDS and TCS' })).toHaveAttribute('href', '/tds');
  });

  it('says so when nothing is waiting, and can try again after a failure', async () => {
    getSuppliers.mockResolvedValue({ today: '2026-12-23', late: none, soon: none, byYearEnd: none, yearEnd: '2027-03-31', notAsked: 0 });
    getNotices.mockRejectedValue(new Error('down'));
    await renderPage(<><NoticesCard /><SmallSuppliersCard /></>, '/', '/');
    expect(await screen.findByText('No small supplier is waiting for payment.')).toBeInTheDocument();
    getNotices.mockResolvedValue({ open: 0, late: 0, soon: 0, demand: '0.00' });
    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No tax notice needs a reply.')).toBeInTheDocument();
  });

  it('asks for nothing and shows nothing without the permission', async () => {
    signIn(['company.view']);
    await renderPage(<><NoticesCard /><PracticeNoticesCard firmId={FIRM} /><SmallSuppliersCard /><TaxDeductedCard /></>, '/', '/');
    await waitFor(() => expect(screen.queryByRole('heading')).not.toBeInTheDocument());
    for (const spy of [getNotices, listForFirm, getSuppliers, getTds]) expect(spy).not.toHaveBeenCalled();
  });
});
