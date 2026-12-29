import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { page, preloadPages } from './lazyPage.js';

const load = () => Promise.resolve({ Hello: () => <p>Hello</p> });

describe('page', () => {
  it('shows the frame of the page until its code arrives', async () => {
    const Page = page(load, 'Hello');
    render(<Page />, { wrapper: MemoryRouter });
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(await screen.findByText('Hello')).toBeInTheDocument();
  });

  it('opens at once when the code was fetched ahead', async () => {
    const Page = page(load, 'Hello');
    await preloadPages();
    render(<Page />, { wrapper: MemoryRouter });
    expect(screen.getByText('Hello')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
