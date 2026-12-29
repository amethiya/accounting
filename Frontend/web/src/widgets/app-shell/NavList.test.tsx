import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { NavList } from './NavList.js';
import { NAV_SECTIONS } from './navTree.js';
import type * as NavTree from './navTree.js';
import { loadTestStrings } from '../../shared/testing/loadTestStrings.js';
import { TranslatedTestProviders } from '../../shared/testing/TranslatedTestProviders.js';

// Which sections a person may see is tested elsewhere; here every one is shown, without the counts that need the server.
vi.mock('./useVisibleNav.js', async () => {
  const { NAV_SECTIONS: all } = await vi.importActual<typeof NavTree>('./navTree.js');
  const sections = all.map((section) => ({ ...section, items: section.items.map((leaf) => ({ ...leaf, badge: undefined })) }));
  return { useVisibleNav: () => sections, useNavSyncing: () => false };
});

describe('NavList', () => {
  beforeAll(() => loadTestStrings());
  beforeEach(() => window.localStorage.clear());

  it('closes the open section when another one is opened', async () => {
    const user = userEvent.setup();
    const start = NAV_SECTIONS.find((section) => section.id === 'sales')!.items[0]!.path;
    render(
      <TranslatedTestProviders>
        <MemoryRouter initialEntries={[start]}>
          <NavList />
        </MemoryRouter>
      </TranslatedTestProviders>,
    );
    const open = () => screen.getAllByRole('button').filter((b) => b.getAttribute('aria-expanded') === 'true').map((b) => b.getAttribute('aria-controls'));
    expect(open()).toEqual(['nav-group-sales']);

    const purchases = screen.getAllByRole('button').find((b) => b.getAttribute('aria-controls') === 'nav-group-purchases')!;
    await user.click(purchases);
    expect(open()).toEqual(['nav-group-purchases']);
    await user.click(purchases);
    expect(open()).toEqual([]);
  });
});
