import type { UiText } from './UiText.js';

/**
 * What a component renders when no provider is mounted: the key path itself
 * (`ui.dialog.close`), never English. A missing provider is loud, not silently
 * English (T-0501 D4).
 */
export const KEY_PATH_TEXT: UiText = {
  dialog: { close: 'ui.dialog.close' },
  toast: { dismiss: 'ui.toast.dismiss', region: () => 'ui.toast.region' },
  spinner: { loading: 'ui.spinner.loading' },
  select: { placeholder: 'ui.select.placeholder' },
  combobox: {
    placeholder: 'ui.combobox.placeholder',
    loading: 'ui.combobox.loading',
    clearSelection: 'ui.combobox.clearSelection',
    noResults: 'ui.combobox.noResults',
  },
  search: { placeholder: 'ui.search.placeholder', clear: 'ui.search.clear' },
  pagination: {
    label: 'ui.pagination.label',
    previous: 'ui.pagination.previous',
    next: 'ui.pagination.next',
    rowsPerPage: 'ui.pagination.rowsPerPage',
    summary: () => 'ui.pagination.summary',
    pageOf: () => 'ui.pagination.pageOf',
  },
  dataTable: {
    selectPage: 'ui.dataTable.selectPage',
    actions: 'ui.dataTable.actions',
    moreActions: () => 'ui.dataTable.moreActions',
    empty: 'ui.dataTable.empty',
    columns: 'ui.dataTable.columns',
    columnsReset: 'ui.dataTable.columnsReset',
    totals: 'ui.dataTable.totals',
  },
  filterBar: {
    filters: 'ui.filterBar.filters',
    clearAll: 'ui.filterBar.clearAll',
    activeFilters: () => 'ui.filterBar.activeFilters',
    apply: 'ui.filterBar.apply',
    removeFilter: 'ui.filterBar.removeFilter',
  },
  emptyState: { clearFilters: 'ui.emptyState.clearFilters' },
  skeleton: { loading: 'ui.skeleton.loading' },
  statCard: { open: () => 'ui.statCard.open' },
  confirmDialog: {
    confirm: 'ui.confirmDialog.confirm',
    cancel: 'ui.confirmDialog.cancel',
    typeToConfirm: () => 'ui.confirmDialog.typeToConfirm',
    working: 'ui.confirmDialog.working',
  },
  chart: { noData: 'ui.chart.noData', dataTable: 'ui.chart.dataTable' },
  breadcrumbs: { label: 'ui.breadcrumbs.label', back: () => 'ui.breadcrumbs.back' },
  drawer: { close: 'ui.drawer.close' },
  statusBadge: { active: 'ui.statusBadge.active', inactive: 'ui.statusBadge.inactive' },
  commandPalette: {
    navigate: 'ui.commandPalette.navigate',
    select: 'ui.commandPalette.select',
    secondary: 'ui.commandPalette.secondary',
    close: 'ui.commandPalette.close',
  },
  calendar: {
    locale: 'en',
    open: 'ui.calendar.open',
    previousMonth: 'ui.calendar.previousMonth',
    nextMonth: 'ui.calendar.nextMonth',
    today: 'ui.calendar.today',
    clear: 'ui.calendar.clear',
    anyDate: 'ui.calendar.anyDate',
    range: () => 'ui.calendar.range',
    since: () => 'ui.calendar.since',
    until: () => 'ui.calendar.until',
    pickStart: 'ui.calendar.pickStart',
    pickEnd: 'ui.calendar.pickEnd',
    presets: {
      today: 'ui.calendar.presets.today',
      thisMonth: 'ui.calendar.presets.thisMonth',
      lastMonth: 'ui.calendar.presets.lastMonth',
      thisQuarter: 'ui.calendar.presets.thisQuarter',
      thisYear: 'ui.calendar.presets.thisYear',
      lastYear: 'ui.calendar.presets.lastYear',
    },
  },
  guide: { steps: 'ui.guide.steps', tips: 'ui.guide.tips', related: 'ui.guide.related' },
};
