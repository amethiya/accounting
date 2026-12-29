import { render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { GstStatusCard } from './GstStatusCard.js';
import * as gstApi from '../../../shared/api/gst.js';
import { i18n } from '../../../shared/i18n/index.js';
import enDashboard from '../../../shared/i18n/locales/en/dashboard.json';
import { useSessionStore } from '../../../shared/model/session.store.js';
import { TestProviders } from '../../../shared/testing/renderTestUtils.js';
import { resetSessionForTest } from '../../../shared/testing/sessionTestUtils.js';

const FIRM = '11111111-1111-4111-8111-111111111111';
const getStatus = vi.spyOn(gstApi, 'getPracticeGstStatus');

function renderCard(overdue: number) {
  getStatus.mockResolvedValue({
    data: [], page: 1, pageSize: 1, total: 0, totalPages: 1,
    summary: { clients: 9, gstr1Filed: 0, gstr3bFiled: 0, pending: 5, overdue, notRegistered: 0 },
  });
  render(
    <I18nextProvider i18n={i18n}><TestProviders>
      <MemoryRouter>
        <GstStatusCard firmId={FIRM} />
      </MemoryRouter>
    </TestProviders></I18nextProvider>,
  );
}

/** T-1915 D4: the practice home card shows late clients and opens the board, filtered when there are any. */
describe('GstStatusCard', () => {
  beforeAll(async () => {
    if (!i18n.isInitialized) await i18n.init({ lng: 'en', fallbackLng: 'en', resources: {}, interpolation: { escapeValue: false } });
    i18n.addResourceBundle('en', 'dashboard', enDashboard, true, true);
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    resetSessionForTest();
    useSessionStore.setState({ status: 'authenticated', permissions: ['company.view'], contextStatus: 'ready' });
    getStatus.mockReset();
  });

  it('shows the overdue count and links to the late clients', async () => {
    renderCard(3);
    expect((await screen.findByText('3')).closest('.stat-card')).toHaveClass('stat-danger');
    expect(screen.getByText(/^5 clients still to file for /)).toBeInTheDocument();
    expect(screen.getByRole('link').getAttribute('href')).toMatch(/^\/practice\/gst\?period=\d{4}-\d{2}&status=overdue$/);
  });

  it('links to the whole board when nobody is late', async () => {
    renderCard(0);
    expect((await screen.findByText('0')).closest('.stat-card')).not.toHaveClass('stat-danger');
    expect(screen.getByRole('link').getAttribute('href')).toMatch(/^\/practice\/gst\?period=\d{4}-\d{2}$/);
  });
});
