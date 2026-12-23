import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MonthsDueCard } from './MonthsDueCard.js';
import { SignOffWaitingCard } from './SignOffWaitingCard.js';
import { ID, asDesktop, stubRequests } from '../../../shared/testing/practiceClientFixtures.js';
import { renderPage } from '../../../shared/testing/renderPage.js';
import { month, monthsView, signOff, signOffList } from '../../../shared/testing/signOffFixtures.js';
import { signIn } from '../../../shared/testing/yearEndFixtures.js';

describe('the customer home', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T06:00:00Z') });
    asDesktop();
    signIn(['portal.view', 'portal.create', 'portal.edit']);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('asks for the oldest month that is not complete, not for the one still running', async () => {
    stubRequests({ 'GET /portal/months': () => monthsView({ months: [month({ period: '2026-12', state: 'open' }), month(), month({ period: '2026-10' })] }) });
    await renderPage(<MonthsDueCard onSend={() => undefined} />, '/', '/');
    expect(await screen.findByText('October 2026')).toBeInTheDocument();
    expect(screen.queryByText('December 2026')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '1 more month waits' })).toHaveAttribute('href', '/papers/months');
  });

  it('says when everything is in', async () => {
    stubRequests({ 'GET /portal/months': () => monthsView({ months: [month({ state: 'complete' })] }) });
    await renderPage(<MonthsDueCard onSend={() => undefined} />, '/', '/');
    expect(await screen.findByText('Everything for November 2026 is in. Nothing more to send.')).toBeInTheDocument();
  });

  it('points at figures that wait for a yes', async () => {
    stubRequests({ 'GET /sign-offs': () => signOffList([signOff(1)]) });
    await renderPage(<SignOffWaitingCard />, '/', '/');
    expect(await screen.findByRole('link', { name: 'Read and approve' })).toHaveAttribute('href', `/sign-offs/${ID(1)}`);
  });
});
