# The table

One table for every list in both portals. You describe it; it draws itself.

```
DataTable
├─ TableToolbar      above the rows
│  ├─ SearchInput        search={...}
│  ├─ TableFilter        filters={...}      the Filters button, its panel and Apply
│  └─ TableColumnChooser columnChooser      hide and show columns
├─ Table             the rows on a computer
│  ├─ TableHeader → TableColumn    titles, sorting
│  ├─ TableBody   → TableRow → TableCell
│  ├─ TableFooter                  totals={...}
│  └─ Pagination   pagination={...}  at the foot of the card: First, Previous, Next, Last, rows per page, count
└─ TableCards        the rows on a phone, one card each, with the same pages bar after them
```

Every setting is optional. Leave it out, or pass `enabled: false`, and that part is not there.

## A list the server pages

```tsx
const list = useListQueryParams({ allowedSortKeys: ['name'], filterKeys: ['city', 'dateFrom', 'dateTo'] });
const query = useParties({ page: list.page, pageSize: list.pageSize, search: list.search, ...list.filters });

<DataTable
  tableId="masters.parties"
  columns={columns}
  data={query.data?.data ?? []}
  getRowId={(row) => row.id}
  loading={query.isPending}
  error={query.error ? <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('what')} /> : undefined}
  search={{ value: list.searchInput, onChange: list.setSearchInput, placeholder: t('search') }}
  filters={{ fields, values: list.filters, onApply: list.setFilters, onClear: list.clearFilters }}
  sort={list.sort}
  onSortChange={list.setSort}
  refreshing={query.isPlaceholderData}
  pagination={tablePages(query.data, list)}
  columnChooser
/>
```

`useListQueryParams` (in each portal) keeps all of it in the page's address, so Back and a shared link work.
`tablePages` turns the server's answer into the `pagination` setting. `notice` puts a message or a strip of figures between
the toolbar and the rows. A shared list that lets its page add filters takes `TableControls` as a prop and passes it on.

## A short list that is already in the browser

```tsx
<DataTable
  columns={columns}
  getRowId={(row) => row.id}
  {...useLocalTable(rows, { searchText: (row) => row.name, pageSize: 25 })}
/>
```

## Columns

```tsx
{ id: 'total', header: t('total'), cell: ({ row }) => formatMoney(row.original.total),
  meta: { kind: 'money', sortKey: 'total', mobile: 'detail' } }
```

- `kind`: `text`, `money`, `number`, `date` or `status`. It sets the side, the digits and the wrapping.
- `sortKey`: what `onSortChange` gets. Without it the column does not sort.
- `mobile`: `title`, `subtitle`, `detail`, `wide` (a detail on its own line) or `hidden` on the phone card.

## Filters

```tsx
const fields: FilterField[] = [
  { type: 'select', name: 'status', label: t('status'), options, placeholder: t('allStatuses') },
  { type: 'multiselect', name: 'kind', label: t('kind'), options },
  { type: 'daterange', label: t('date'), from: 'dateFrom', to: 'dateTo' },
  { type: 'checkbox', name: 'overdue', label: t('overdue') },
  { type: 'custom', name: 'customerId', label: t('customer'),
    render: ({ id, value, onChange }) => <CustomerPicker id={id} value={value} onChange={onChange} />,
    format: (id) => nameOf(id) },
];
```

- Also `text`, `date` and `combobox` (one choice from a long list). Values are text: a tick is `"true"`, several choices are joined by commas.
- `hidden: true` leaves a filter out for now, for example when the person may not use it. `on` is the value a tick stands for, `max` the last date to pick.
- Nothing changes until Apply. The tags under the toolbar are made for you.
- When one filter decides what another offers, pass a function: `fields: (picked) => [...]`.
- Options that come from the server: load them with a query and pass them as `options`.

## A table of an unusual shape

A report with groups or a grid with inputs uses the parts directly: `Table`, `TableHeader`, `TableColumn`,
`TableBody`, `TableRow`, `TableCell`, `TableFooter`. `TableRow tone="muted"` colours a heading row, `TableCell rowHeader` names
its row, and `Table maxHeight="fit"` keeps the titles and totals in view while the rows scroll. Pages belong to the table: pass `pagination` to `Table`, and do not place a `Pagination` under one. Do not write a bare `<table>` with its own classes.

Colours come from the theme only, so a new theme reaches every table by itself.
