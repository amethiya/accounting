import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo } from 'react';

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

function pageWindow(page: number, totalPages: number): number[] {
  const span = 2;
  const start = Math.max(1, page - span);
  const end = Math.min(totalPages, page + span);
  const pages: number[] = [];
  for (let p = start; p <= end; p++) pages.push(p);
  return pages;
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
  const pages = useMemo(() => pageWindow(page, safeTotalPages), [page, safeTotalPages]);

  const canPrev = page > 1;
  const canNext = page < safeTotalPages;

  return (
    <nav
      aria-label={text.pagination.label}
      className={cn(
        'flex flex-col-reverse items-center justify-between gap-3 sm:flex-row',
        className,
      )}
    >
      {isDesktop ? (
        <p className="text-sm text-text-muted">
          {text.pagination.summary({ from: start, to: end, total })}
        </p>
      ) : (
        <p className="text-sm text-text-muted">
          {text.pagination.pageOf({ page, totalPages: safeTotalPages })}
        </p>
      )}

      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          aria-label={text.pagination.previous}
          disabled={!canPrev}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft aria-hidden="true" className="h-4 w-4" />
        </Button>

        {isDesktop
          ? pages.map((p) => (
              <Button
                key={p}
                variant={p === page ? 'primary' : 'ghost'}
                size="sm"
                aria-current={p === page ? 'page' : undefined}
                onClick={() => onPageChange(p)}
              >
                {p}
              </Button>
            ))
          : null}

        <Button
          variant="ghost"
          size="icon"
          aria-label={text.pagination.next}
          disabled={!canNext}
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRight aria-hidden="true" className="h-4 w-4" />
        </Button>
      </div>

      {isDesktop ? (
        <div className="flex items-center gap-2">
          <span className="text-sm text-text-muted">{text.pagination.rowsPerPage}</span>
          <Select
            aria-label={text.pagination.rowsPerPage}
            className="w-20"
            value={String(pageSize)}
            onValueChange={(v) => onPageSizeChange(Number(v))}
            options={PAGE_SIZE_OPTIONS.map((size) => ({
              value: String(size),
              label: String(size),
            }))}
          />
        </div>
      ) : null}
    </nav>
  );
}
