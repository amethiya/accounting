import { describe, expect, it, vi } from 'vitest';

import { tablePages } from './tablePages.js';

const asked = { page: 3, pageSize: 50, setPage: vi.fn(), setPageSize: vi.fn() };

describe('tablePages', () => {
  it('shows what the server answered', () => {
    expect(tablePages({ page: 2, pageSize: 25, total: 60, totalPages: 3 }, asked)).toMatchObject({ page: 2, pageSize: 25, total: 60, totalPages: 3 });
  });

  it('shows the page asked for until the server answers', () => {
    expect(tablePages(undefined, asked)).toMatchObject({ page: 3, pageSize: 50, total: 0, totalPages: 1 });
  });
});
