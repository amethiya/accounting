import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

import { pageNumbers } from './tablePages.js';
import { Button } from '../components/Button.js';
import { Select } from '../components/Select.js';
import { cn } from '../lib/cn.js';
import { BREAKPOINTS, useMediaQuery } from '../lib/useMediaQuery.js';
import { useUiText } from '../text/useUiText.js';

const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

export interface PaginationProps {
  page: number;
  pageSize: number;
  /** How many records there are on all pages together. */
  total: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  className?: string;
}

export interface TablePaginationConfig extends Omit<PaginationProps, 'className'> {
  /** Default true. */
  enabled?: boolean | undefined;
}

/** The bar at the foot of a table: the count of records, rows per page, then the page numbers between the arrows. A phone says "Page 2 of 5" in place of the numbers. */
export function Pagination({ page, pageSize, total, totalPages, onPageChange, onPageSizeChange, className }: PaginationProps) {
  const text = useUiText().pagination;
  const isDesktop = useMediaQuery(BREAKPOINTS.md);
  const lastPage = Math.max(totalPages, 1);
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const atStart = page <= 1;
  const atEnd = page >= lastPage;
  // A list may start with a size of its own; without it the box would be empty.
  const sizes = [...new Set<number>([...PAGE_SIZE_OPTIONS, pageSize])].sort((a, b) => a - b);

  return (
    <nav aria-label={text.label} className={cn('flex flex-col items-center justify-between gap-3 md:flex-row', className)}>
      <p className="flex flex-wrap items-center justify-center gap-x-3 text-sm text-text-muted">
        {isDesktop ? null : <span className="font-medium text-text">{text.pageOf({ page, totalPages: lastPage })}</span>}
        <span>{text.summary({ from, to, total })}</span>
      </p>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <div className="flex items-center gap-2 md:mr-4">
          <span className="text-sm text-text-muted">{text.rowsPerPage}</span>
          <Select
            aria-label={text.rowsPerPage}
            className="h-9 w-20 py-1"
            value={String(pageSize)}
            onValueChange={(size) => onPageSizeChange(Number(size))}
            options={sizes.map((size) => ({ value: String(size), label: String(size) }))}
          />
        </div>
        <div className="flex items-center gap-1.5">
          <Button type="button" variant="outline" size="icon" aria-label={text.first} disabled={atStart} onClick={() => onPageChange(1)}>
            <ChevronsLeft aria-hidden="true" className="h-4 w-4" />
          </Button>
          <Button type="button" variant="outline" size="icon" aria-label={text.previous} disabled={atStart} onClick={() => onPageChange(page - 1)}>
            <ChevronLeft aria-hidden="true" className="h-4 w-4" />
          </Button>
          {isDesktop
            ? pageNumbers(page, lastPage).map((number, i) =>
                number === null ? (
                  <span key={`gap-${i}`} aria-hidden="true" className="px-1 text-text-muted">
                    …
                  </span>
                ) : (
                  <Button
                    key={number}
                    type="button"
                    variant={number === page ? 'primary' : 'outline'}
                    className="min-w-10 px-2 tabular-nums"
                    aria-label={text.pageOf({ page: number, totalPages: lastPage })}
                    aria-current={number === page ? 'page' : undefined}
                    onClick={() => onPageChange(number)}
                  >
                    {number}
                  </Button>
                ),
              )
            : null}
          <Button type="button" variant="outline" size="icon" aria-label={text.next} disabled={atEnd} onClick={() => onPageChange(page + 1)}>
            <ChevronRight aria-hidden="true" className="h-4 w-4" />
          </Button>
          <Button type="button" variant="outline" size="icon" aria-label={text.last} disabled={atEnd} onClick={() => onPageChange(lastPage)}>
            <ChevronsRight aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </nav>
  );
}
