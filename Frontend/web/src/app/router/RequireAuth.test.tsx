import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { RequireAuth } from './RequireAuth.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { loadTestStrings } from '../../shared/testing/loadTestStrings.js';
import { resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';
import { TranslatedTestProviders } from '../../shared/testing/TranslatedTestProviders.js';

/**
 * T-0208 ticket test list — "RequireAuth": renders children when
 * authenticated; redirects to `/login` when anonymous; renders a loading
 * state (not children, not a redirect) while bootstrapping.
 */
describe('RequireAuth', () => {
  beforeAll(() => loadTestStrings());

  beforeEach(() => {
    resetSessionForTest();
  });

  function renderGuarded() {
    render(
      <TranslatedTestProviders>
        <MemoryRouter initialEntries={['/protected']}>
          <Routes>
            <Route path="/login" element={<div>Login page</div>} />
            <Route
              path="/protected"
              element={
                <RequireAuth>
                  <div>Protected content</div>
                </RequireAuth>
              }
            />
          </Routes>
        </MemoryRouter>
      </TranslatedTestProviders>,
    );
  }

  it('renders children when authenticated', () => {
    useSessionStore.setState({ status: 'authenticated' });
    renderGuarded();
    expect(screen.getByText('Protected content')).toBeInTheDocument();
    expect(screen.queryByText('Login page')).not.toBeInTheDocument();
  });

  it('redirects to /login when anonymous', () => {
    useSessionStore.setState({ status: 'anonymous' });
    renderGuarded();
    expect(screen.getByText('Login page')).toBeInTheDocument();
    expect(screen.queryByText('Protected content')).not.toBeInTheDocument();
  });

  it('renders a loading state — neither children nor a redirect — while bootstrapping', () => {
    useSessionStore.setState({ status: 'bootstrapping' });
    renderGuarded();
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(screen.queryByText('Protected content')).not.toBeInTheDocument();
    expect(screen.queryByText('Login page')).not.toBeInTheDocument();
  });
});
