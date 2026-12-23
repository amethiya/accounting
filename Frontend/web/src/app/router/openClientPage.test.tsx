import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { lazy, Suspense } from 'react';
import type { ReactNode } from 'react';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RequireMode } from './RequireMode.js';
import { getMyPermissions, switchCompany } from '../../shared/api/practice.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { useSessionStore } from '../../shared/model/session.store.js';

vi.mock('../../shared/api/practice.js', () => ({ getMyPermissions: vi.fn(), switchCompany: vi.fn() }));

const COMPANY = '11111111-1111-4111-8111-111111111111';

/** Pages load on demand in the app, which is what kept the old page on screen. */
const StatementFiles = lazy(async () => {
  await new Promise((resolve) => setTimeout(resolve, 30));
  return { default: () => <p>Statement files</p> };
});

function FirmPage() {
  const { switchToCompany } = useActingContext();
  return (
    <button type="button" onClick={() => void switchToCompany(COMPANY, '/statement/uploads?panel=1')}>
      Open in client
    </button>
  );
}

beforeEach(() => {
  useSessionStore.setState({ actingContext: { kind: 'scope', scopeType: 'ca_firm', scopeId: 'firm-1' }, resolvedContext: null });
  vi.mocked(switchCompany).mockResolvedValue(undefined as never);
  vi.mocked(getMyPermissions).mockResolvedValue({ permissions: ['statement.view'], companyId: COMPANY, scope: null, via: null, supportAccess: null } as never);
});

describe('opening a client from a page of the firm', () => {
  it('lands on the page that was asked for, not on the dashboard', async () => {
    const page = (mode: 'practice' | 'company', children: ReactNode) => <RequireMode mode={mode}>{children}</RequireMode>;
    const router = createMemoryRouter(
      [
        {
          // As in the app: one loading boundary around every page, so a slow page keeps the old one on screen.
          element: <Suspense fallback={<p>Loading</p>}><Outlet /></Suspense>,
          children: [
            { path: '/', element: <p>Dashboard</p> },
            { path: '/practice/statements', element: page('practice', <FirmPage />) },
            { path: '/statement/uploads', element: page('company', <StatementFiles />) },
          ],
        },
      ],
      { initialEntries: ['/practice/statements'] },
    );
    const navigate = vi.spyOn(router, 'navigate');
    render(<RouterProvider router={router} future={{ v7_startTransition: true }} />);

    await userEvent.setup().click(screen.getByRole('button', { name: 'Open in client' }));

    expect(await screen.findByText('Statement files')).toBeInTheDocument();
    // Asserted too because the test renderer commits every page at once, which hides the fault a browser shows.
    expect(navigate).toHaveBeenCalledWith('/statement/uploads?panel=1', expect.objectContaining({ flushSync: true }));
    expect(router.state.location.pathname + router.state.location.search).toBe('/statement/uploads?panel=1');
  });
});
