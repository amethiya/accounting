import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { NavList } from './NavList.js';
import { useSessionStore } from '../../shared/model/session.store.js';
import { loadCopyForTest } from '../../shared/testing/i18nForTest.js';
import { resetSessionForTest } from '../../shared/testing/sessionTestUtils.js';
import { TranslatedTestProviders } from '../../shared/testing/TranslatedTestProviders.js';

describe('NavList', () => {
  beforeAll(() => loadCopyForTest());
  beforeEach(() => {
    window.localStorage.clear();
    resetSessionForTest();
    useSessionStore.setState({ status: 'authenticated', permissions: ['company.view', 'plans.view', 'users.view', 'audit.view'] });
  });

  it('closes the open section when another one is opened', async () => {
    const user = userEvent.setup();
    render(
      <TranslatedTestProviders>
        <MemoryRouter initialEntries={['/firms']}>
          <NavList />
        </MemoryRouter>
      </TranslatedTestProviders>,
    );
    const open = () => screen.getAllByRole('button').filter((b) => b.getAttribute('aria-expanded') === 'true').map((b) => b.getAttribute('aria-controls'));
    expect(open()).toEqual(['nav-group-customers']);

    const commercial = screen.getAllByRole('button').find((b) => b.getAttribute('aria-controls') === 'nav-group-commercial')!;
    await user.click(commercial);
    expect(open()).toEqual(['nav-group-commercial']);
    await user.click(commercial);
    expect(open()).toEqual([]);
  });
});
