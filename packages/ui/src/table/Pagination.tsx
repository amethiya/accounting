import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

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

/** The bar under a table: the page, the count of records, rows per page, then First, Previous, Next and Last. */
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
        <span className="font-medium text-text">{text.pageOf({ page, totalPages: lastPage })}</span>
        <span>{text.summary({ from, to, total })}</span>
      </p>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <div className="flex items-center gap-2 md:mr-4">
          <span className="text-sm text-text-muted">{text.rowsPerPage}</span>
          <Select
            aria-label={text.rowsPerPage}
            className="w-20"
            value={String(pageSize)}
            onValueChange={(size) => onPageSizeChange(Number(size))}
            options={sizes.map((size) => ({ value: String(size), label: String(size) }))}
          />
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size={isDesktop ? 'md' : 'icon'} aria-label={text.first} disabled={atStart} onClick={() => onPageChange(1)}>
            <ChevronsLeft aria-hidden="true" className="h-4 w-4" />
            {isDesktop ? text.firstShort : null}
          </Button>
          <Button type="button" variant="outline" aria-label={text.previous} disabled={atStart} onClick={() => onPageChange(page - 1)}>
            <ChevronLeft aria-hidden="true" className="h-4 w-4" />
            {text.previousShort}
          </Button>
          <Button type="button" variant="outline" aria-label={text.next} disabled={atEnd} onClick={() => onPageChange(page + 1)}>
            {text.nextShort}
            <ChevronRight aria-hidden="true" className="h-4 w-4" />
          </Button>
          <Button type="button" variant="outline" size={isDesktop ? 'md' : 'icon'} aria-label={text.last} disabled={atEnd} onClick={() => onPageChange(lastPage)}>
            {isDesktop ? text.lastShort : null}
            <ChevronsRight aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </nav>
  );
}
