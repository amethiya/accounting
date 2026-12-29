import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Card } from './Card.js';
import { PageHeader, PageHeaderWhileLoading } from './PageHeader.js';
import { CardSkeleton, PageSkeleton } from './Skeletons.js';
import { PageHeaderDefaultsContext } from '../lib/pageHeaderDefaults.js';

const shell = (page: React.ReactNode, title?: string) => (
  <PageHeaderDefaultsContext.Provider value={{ path: <nav>Sales / Invoices</nav>, title }}>
    <PageHeaderWhileLoading />
    {page}
  </PageHeaderDefaultsContext.Provider>
);

describe('PageHeaderWhileLoading', () => {
  it('shows the path and the title over a loading page, and gives way to the header of the page', () => {
    const { rerender } = render(shell(<PageSkeleton variant="list" />, 'Invoices'));
    expect(screen.getByText('Sales / Invoices')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Invoices' })).toBeInTheDocument();

    rerender(shell(<PageHeader title="All invoices" />, 'Invoices'));
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['All invoices']);
    expect(screen.getAllByText('Sales / Invoices')).toHaveLength(1);
  });

  it('keeps out of the way when the page has its own header, or is not loading', () => {
    const { rerender } = render(
      shell(
        <>
          <PageHeader title="Invoices" />
          <CardSkeleton />
        </>,
        'Invoices',
      ),
    );
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    rerender(shell(<p>Not found</p>, 'Invoices'));
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('draws no second frame inside a card', () => {
    render(
      <Card>
        <CardSkeleton className="h-40" />
      </Card>,
    );
    expect(screen.getByRole('status')).not.toHaveClass('border');
  });
});
