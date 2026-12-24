import { render } from '@testing-library/react';
import type { RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';

import type { UiText } from '../text/UiText.js';
import { UiTextProvider } from '../text/UiTextProvider.js';

/** Test-only English dictionary, standing in for the one each portal builds from its `ui` translations. */
export const ENGLISH_TEXT: UiText = {
  dialog: { close: 'Close' },
  toast: { dismiss: 'Dismiss', region: ({ hotkey }) => `Notifications (${hotkey})` },
  spinner: { loading: 'Loading' },
  select: { placeholder: 'Select…' },
  combobox: { placeholder: 'Search…', loading: 'Loading…', clearSelection: 'Clear selection', noResults: 'No results' },
  search: { placeholder: 'Search…', clear: 'Clear search' },
  pagination: {
    label: 'Pagination',
    first: 'First page',
    previous: 'Previous page',
    next: 'Next page',
    last: 'Last page',
    firstShort: 'First',
    previousShort: 'Previous',
    nextShort: 'Next',
    lastShort: 'Last',
    rowsPerPage: 'Rows per page',
    summary: ({ from, to, total }) => `Showing ${from}–${to} of ${total} records`,
    pageOf: ({ page, totalPages }) => `Page ${page} of ${totalPages}`,
  },
  dataTable: {
    selectPage: 'Select all rows on this page',
    actions: 'Actions',
    moreActions: ({ title }) => (title ? `More actions for ${title}` : 'More actions'),
    empty: 'No results',
    columns: 'Columns',
    columnsReset: 'Reset columns',
    totals: 'Total',
  },
  filterBar: {
    filters: 'Filters',
    clearAll: 'Clear all',
    clearTags: 'Clear filters',
    activeFilters: ({ count }) => `Filters, ${count} active`,
    apply: 'Apply',
    removeFilter: 'Remove filter',
    removeNamed: ({ label }) => `Remove filter ${label}`,
    any: 'Any',
    choose: 'Choose',
  },
  multiSelect: { remove: ({ label }) => `Remove ${label}` },
  emptyState: { clearFilters: 'Clear filters' },
  skeleton: { loading: 'Loading' },
  statCard: { open: ({ label }) => `Open ${label}` },
  confirmDialog: { confirm: 'Confirm', cancel: 'Cancel', typeToConfirm: ({ text }) => `Type "${text}" to confirm`, working: 'Working' },
  chart: { noData: 'No data to show', dataTable: 'Chart data' },
  breadcrumbs: { label: 'Breadcrumb', back: ({ label }) => label },
  drawer: { close: 'Close panel' },
  statusBadge: { active: 'Active', inactive: 'Inactive' },
  commandPalette: { navigate: 'Navigate', select: 'Open', secondary: 'How to use', close: 'Close' },
  calendar: {
    locale: 'en-IN',
    open: 'Open calendar',
    dayFirst: 'DD-MM-YYYY',
    previousMonth: 'Previous month',
    nextMonth: 'Next month',
    today: 'Today',
    clear: 'Clear dates',
    anyDate: 'Any date',
    range: ({ from, to }) => `${from} to ${to}`,
    since: ({ date }) => `From ${date}`,
    until: ({ date }) => `Up to ${date}`,
    pickStart: 'Pick the first day, then the last day.',
    pickEnd: 'Now pick the last day.',
  },
  formActions: { more: 'More options', fewer: 'Fewer options' },
  guide: { steps: 'Steps', tips: 'Tips', related: 'Related features' },
  form: {
    save: 'Save',
    cancel: 'Cancel',
    discard: 'Discard',
    discardTitle: 'Discard changes?',
    discardBody: 'You have unsaved changes.',
    checkFields: 'Please check these fields',
    optionsFailed: 'The list could not be loaded.',
    tryAgain: 'Try again',
    showPassword: 'Show what you typed',
    hidePassword: 'Hide what you typed',
    chooseFile: 'Choose file',
    chooseFiles: 'Choose files',
  },
};

/** `render`, inside the text provider every portal mounts. Without it, components show their key paths on purpose. */
export function renderWithText(ui: ReactElement): RenderResult {
  return render(ui, { wrapper: ({ children }) => <UiTextProvider value={ENGLISH_TEXT}>{children}</UiTextProvider> });
}
