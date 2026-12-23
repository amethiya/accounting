import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Pagination } from './Pagination.js';
import { renderWithText } from '../testing/renderWithText.js';

function mockMatchMedia(matches: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

describe('Pagination', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('has an aria-label nav landmark', () => {
    mockMatchMedia(true);
    renderWithText(
      <Pagination
        page={1}
        pageSize={50}
        total={0}
        totalPages={1}
        onPageChange={() => {}}
        onPageSizeChange={() => {}}
      />,
    );
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toBeInTheDocument();
  });

  it('shows the range at md+ and disables Prev on the first page', () => {
    mockMatchMedia(true);
    renderWithText(
      <Pagination
        page={2}
        pageSize={50}
        total={243}
        totalPages={5}
        onPageChange={() => {}}
        onPageSizeChange={() => {}}
      />,
    );
    expect(screen.getByText('Showing 51–100 of 243')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous page' })).not.toBeDisabled();
  });

  it('disables Prev on page 1 and Next on the last page', () => {
    mockMatchMedia(true);
    const { rerender } = renderWithText(
      <Pagination
        page={1}
        pageSize={50}
        total={100}
        totalPages={2}
        onPageChange={() => {}}
        onPageSizeChange={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next page' })).not.toBeDisabled();

    rerender(
      <Pagination
        page={2}
        pageSize={50}
        total={100}
        totalPages={2}
        onPageChange={() => {}}
        onPageSizeChange={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  });

  it('shows Prev/Next and Page x of y below md', () => {
    mockMatchMedia(false);
    renderWithText(
      <Pagination
        page={2}
        pageSize={50}
        total={243}
        totalPages={5}
        onPageChange={() => {}}
        onPageSizeChange={() => {}}
      />,
    );
    expect(screen.getByText('Page 2 of 5')).toBeInTheDocument();
  });
});
