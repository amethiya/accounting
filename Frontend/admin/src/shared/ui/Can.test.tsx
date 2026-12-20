import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { Can } from './Can.js';
import { useSessionStore } from '../model/session.store.js';
import { resetSessionForTest } from '../testing/sessionTestUtils.js';

/**
 * T-0208 ticket test list — "usePermission / <Can>": held key renders,
 * unheld key does not, unknown key does not, no session does not.
 */
describe('<Can>', () => {
  beforeEach(() => {
    resetSessionForTest();
  });

  it('renders children for a permission the session holds', () => {
    useSessionStore.setState({ status: 'authenticated', permissions: ['sales.create'] });
    render(
      <Can permission="sales.create">
        <button>New invoice</button>
      </Can>,
    );
    expect(screen.getByRole('button', { name: 'New invoice' })).toBeInTheDocument();
  });

  it('renders nothing for a permission the session does not hold', () => {
    useSessionStore.setState({ status: 'authenticated', permissions: ['sales.view'] });
    render(
      <Can permission="sales.create">
        <button>New invoice</button>
      </Can>,
    );
    expect(screen.queryByRole('button', { name: 'New invoice' })).not.toBeInTheDocument();
  });

  it('renders nothing for a key unknown to the permission system', () => {
    useSessionStore.setState({ status: 'authenticated', permissions: ['sales.create'] });
    render(
      <Can permission="not.a.real.permission">
        <button>New invoice</button>
      </Can>,
    );
    expect(screen.queryByRole('button', { name: 'New invoice' })).not.toBeInTheDocument();
  });

  it('renders nothing when there is no session at all', () => {
    useSessionStore.setState({ status: 'anonymous', permissions: [] });
    render(
      <Can permission="sales.create">
        <button>New invoice</button>
      </Can>,
    );
    expect(screen.queryByRole('button', { name: 'New invoice' })).not.toBeInTheDocument();
  });
});
