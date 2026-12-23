import { X } from 'lucide-react';
import type { ReactNode, Ref } from 'react';

import { filterTags } from './filterFields.js';
import type { FilterFields, FilterValues } from './filterFields.js';
import { TableFilter } from './TableFilter.js';
import { SearchInput } from '../components/SearchInput.js';
import { useUiText } from '../text/useUiText.js';

export interface TableSearchConfig {
  /** Default true. */
  enabled?: boolean | undefined;
  value: string;
  onChange: (value: string) => void;
  /** Say what can be searched, e.g. "Search by name or number". */
  placeholder?: string | undefined;
  label?: string | undefined;
  inputRef?: Ref<HTMLInputElement> | undefined;
}

export interface TableFilterConfig {
  /** Default true. */
  enabled?: boolean | undefined;
  /** The controls behind the Filters button. */
  fields: FilterFields;
  values: FilterValues;
  /** Gets every filter of the panel in one call; `null` means not in use. */
  onApply: (values: Record<string, string | null>) => void;
  /** What "Clear filters" does. Default: takes every tag off. */
  onClear?: (() => void) | undefined;
}

export interface TableToolbarProps {
  search?: TableSearchConfig | undefined;
  filters?: TableFilterConfig | undefined;
  /** Switches that change the list like tabs do, next to the Filters button. */
  start?: ReactNode;
  /** Already worded by the page, e.g. "128 invoices". */
  resultCount?: ReactNode;
  /** Buttons at the right end. */
  end?: ReactNode;
}

/** The line above a table: search, the Filters button and, under it, a removable tag per filter in use. */
export function TableToolbar({ search, filters, start, resultCount, end }: TableToolbarProps) {
  const text = useUiText();
  const searchOn = search !== undefined && search.enabled !== false;
  const filtersOn = filters !== undefined && filters.enabled !== false;
  const range = (from?: string, to?: string) =>
    from && to ? text.calendar.range({ from, to }) : from ? text.calendar.since({ date: from }) : text.calendar.until({ date: to ?? '' });
  const tags = filtersOn ? filterTags(filters.fields, filters.values, range) : [];
  const hasRight = Boolean(resultCount) || Boolean(end);

  if (!searchOn && !filtersOn && !start && !hasRight) return null;

  const drop = (names: string[]) => filters?.onApply(Object.fromEntries(names.map((name) => [name, null])));
  const clear = () => (filters?.onClear ? filters.onClear() : drop(tags.flatMap((tag) => tag.names)));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {searchOn ? (
          <SearchInput
            value={search.value}
            onChange={search.onChange}
            placeholder={search.placeholder}
            aria-label={search.label ?? search.placeholder ?? text.search.placeholder}
            {...(search.inputRef ? { ref: search.inputRef } : {})}
            className="min-w-44 flex-1 md:w-72 md:flex-none"
          />
        ) : null}
        {filtersOn ? <TableFilter fields={filters.fields} values={filters.values} onApply={filters.onApply} count={tags.length} /> : null}
        {start}
        {hasRight ? (
          <div className="ml-auto flex items-center gap-3">
            {resultCount ? (
              <span className="whitespace-nowrap text-sm text-text-muted" aria-live="polite">
                {resultCount}
              </span>
            ) : null}
            {end}
          </div>
        ) : null}
      </div>
      {tags.length ? (
        <ul className="flex flex-wrap items-center gap-2">
          {tags.map((tag) => (
            <li key={tag.names[0]} className="inline-flex items-center gap-1 rounded-full bg-primary-subtle py-1 pl-3 pr-1.5 text-sm font-medium text-primary">
              {tag.label}
              <button
                type="button"
                onClick={() => drop(tag.names)}
                aria-label={text.filterBar.removeNamed({ label: tag.label })}
                className="rounded-full p-1 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={clear}
              className="rounded-sm px-2 py-1 text-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {text.filterBar.clearTags}
            </button>
          </li>
        </ul>
      ) : null}
    </div>
  );
}
