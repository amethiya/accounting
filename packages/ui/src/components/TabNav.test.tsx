import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TabNav, TabNavItem } from './TabNav.js';

describe('TabNav', () => {
  it('marks the active item with aria-current=page', () => {
    render(
      <TabNav>
        <TabNavItem href="/masters/customers" active>
          Customers
        </TabNavItem>
        <TabNavItem href="/masters/suppliers">Suppliers</TabNavItem>
      </TabNav>,
    );
    expect(screen.getByRole('link', { name: 'Customers' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Suppliers' })).not.toHaveAttribute('aria-current');
  });

  it('supports asChild so packages/ui never imports a router', () => {
    render(
      <TabNav>
        <TabNavItem asChild active>
          <button type="button">Customers</button>
        </TabNavItem>
      </TabNav>,
    );
    expect(screen.getByRole('button', { name: 'Customers' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
