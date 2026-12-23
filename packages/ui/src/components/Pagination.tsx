import { ChevronLeft, ChevronRight } from 'lucide-react';

import { Button } from './Button.js';
import { Select } from './Select.js';
import { cn } from '../lib/cn.js';
import { useMediaQuery, BREAKPOINTS } from '../lib/useMediaQuery.js';
import { useUiText } from '../text/useUiText.js';

const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

export interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  className?: string;
}

export function Pagination({
  page,
  pageSize,
  total,
  totalPages,
  onPageChange,
  onPageSizeChange,
  className,
}: PaginationProps) {
  const text = useUiText();
  const isDesktop = useMediaQuery(BREAKPOINTS.md);
  const safeTotalPages = Math.max(totalPages, 1);
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  // A list may start with a size of its own; without it the box would be empty.
  const sizes = [...new Set<number>([...PAGE_SIZE_OPTIONS, pageSize])].sort((a, b) => a - b);

  const canPrev = page > 1;
  const canNext = page < safeTotalPages;

  return (
    <nav
      aria-label={text.pagination.label}
      className={cn(
        'flex flex-col items-center justify-between gap-3 sm:flex-row',
        className,
      )}
    >
      <p className="text-sm text-text-muted">
        <span className="font-medium text-text">{text.pagination.pageOf({ page, totalPages: safeTotalPages })}</span>
        {isDesktop ? <span className="ml-3">{text.pagination.summary({ from: start, to: end, total })}</span> : null}
      </p>

      <div className="flex items-center gap-2">
        {isDesktop ? (
          <div className="mr-4 flex items-center gap-2">
            <span className="text-sm text-text-muted">{text.pagination.rowsPerPage}</span>
            <Select
              aria-label={text.pagination.rowsPerPage}
              className="w-20"
              value={String(pageSize)}
              onValueChange={(v) => onPageSizeChange(Number(v))}
              options={sizes.map((size) => ({ value: String(size), label: String(size) }))}
            />
          </div>
        ) : null}
        <Button variant="outline" aria-label={text.pagination.previous} disabled={!canPrev} onClick={() => onPageChange(page - 1)}>
          <ChevronLeft aria-hidden="true" className="h-4 w-4" />
          {text.pagination.previousShort}
        </Button>
        <Button variant="outline" aria-label={text.pagination.next} disabled={!canNext} onClick={() => onPageChange(page + 1)}>
          {text.pagination.nextShort}
          <ChevronRight aria-hidden="true" className="h-4 w-4" />
        </Button>
      </div>
    </nav>
  );
}
