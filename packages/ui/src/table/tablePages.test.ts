import { describe, expect, it, vi } from 'vitest';

import { tablePages, pageNumbers } from './tablePages.js';

const asked = { page: 3, pageSize: 50, setPage: vi.fn(), setPageSize: vi.fn() };

describe('tablePages', () => {
  it('shows what the server answered', () => {
    expect(tablePages({ page: 2, pageSize: 25, total: 60, totalPages: 3 }, asked)).toMatchObject({ page: 2, pageSize: 25, total: 60, totalPages: 3 });
  });

  it('shows the page asked for until the server answers', () => {
    expect(tablePages(undefined, asked)).toMatchObject({ page: 3, pageSize: 50, total: 0, totalPages: 1 });
  });
});

describe('pageNumbers', () => {
  it('offers the ends and the pages around the open one', () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(3, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageNumbers(6, 12)).toEqual([1, null, 5, 6, 7, null, 12]);
  });
});
