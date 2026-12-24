import type { UiText } from '@books/ui';
import type { TFunction } from 'i18next';

/**
 * Fills `packages/ui`'s text dictionary from the `ui` namespace (T-0501 D4, C). Interpolated
 * entries are functions so a locale decides the whole sentence, never a concatenation.
 */
export function buildUiText(t: TFunction<'ui'>): UiText {
  return {
    dialog: { close: t('dialog.close') },
    toast: {
      dismiss: t('toast.dismiss'),
      region: ({ hotkey }) => t('toast.region', { hotkey }),
    },
    spinner: { loading: t('spinner.loading') },
    select: { placeholder: t('select.placeholder') },
    combobox: {
      placeholder: t('combobox.placeholder'),
      loading: t('combobox.loading'),
      clearSelection: t('combobox.clearSelection'),
      noResults: t('combobox.noResults'),
    },
    search: { placeholder: t('search.placeholder'), clear: t('search.clear') },
    pagination: {
      label: t('pagination.label'),
      first: t('pagination.first'),
      previous: t('pagination.previous'),
      next: t('pagination.next'),
      last: t('pagination.last'),
      firstShort: t('pagination.firstShort'),
      previousShort: t('pagination.previousShort'),
      nextShort: t('pagination.nextShort'),
      lastShort: t('pagination.lastShort'),
      rowsPerPage: t('pagination.rowsPerPage'),
      summary: ({ from, to, total }) => t('pagination.summary', { from, to, total }),
      pageOf: ({ page, totalPages }) => t('pagination.pageOf', { page, totalPages }),
    },
    dataTable: {
      selectPage: t('dataTable.selectPage'),
      actions: t('dataTable.actions'),
      moreActions: ({ title }) =>
        title ? t('dataTable.moreActionsFor', { title }) : t('dataTable.moreActions'),
      empty: t('dataTable.empty'),
      columns: t('dataTable.columns'),
      columnsReset: t('dataTable.columnsReset'),
      totals: t('dataTable.totals'),
    },
    filterBar: {
      filters: t('filterBar.filters'),
      clearAll: t('filterBar.clearAll'),
      clearTags: t('filterBar.clearTags'),
      activeFilters: ({ count }) => t('filterBar.activeFilters', { count }),
      apply: t('filterBar.apply'),
      removeFilter: t('filterBar.removeFilter'),
      removeNamed: ({ label }) => t('filterBar.removeNamed', { label }),
      any: t('filterBar.any'),
      choose: t('filterBar.choose'),
    },
    multiSelect: { remove: ({ label }) => t('multiSelect.remove', { label }) },
    emptyState: { clearFilters: t('emptyState.clearFilters') },
    skeleton: { loading: t('skeleton.loading') },
    statCard: { open: ({ label }) => t('statCard.open', { label }) },
    confirmDialog: {
      confirm: t('confirmDialog.confirm'),
      cancel: t('confirmDialog.cancel'),
      typeToConfirm: ({ text }) => t('confirmDialog.typeToConfirm', { text }),
      working: t('confirmDialog.working'),
    },
    chart: { noData: t('chart.noData'), dataTable: t('chart.dataTable') },
    breadcrumbs: { label: t('breadcrumbs.label'), back: ({ label }) => t('breadcrumbs.back', { label }) },
    drawer: { close: t('drawer.close') },
    statusBadge: { active: t('statusBadge.active'), inactive: t('statusBadge.inactive') },
    commandPalette: {
      navigate: t('commandPalette.navigate'),
      select: t('commandPalette.select'),
      secondary: t('commandPalette.secondary'),
      close: t('commandPalette.close'),
    },
    calendar: {
      locale: t('calendar.locale'),
      open: t('calendar.open'),
      previousMonth: t('calendar.previousMonth'),
      nextMonth: t('calendar.nextMonth'),
      today: t('calendar.today'),
      clear: t('calendar.clear'),
      anyDate: t('calendar.anyDate'),
      pickStart: t('calendar.pickStart'),
      pickEnd: t('calendar.pickEnd'),
      range: ({ from, to }) => t('calendar.range', { from, to }),
      since: ({ date }) => t('calendar.since', { date }),
      until: ({ date }) => t('calendar.until', { date }),
    },
    guide: { steps: t('guide.steps'), tips: t('guide.tips'), related: t('guide.related') },
    form: {
      save: t('form.save'),
      cancel: t('form.cancel'),
      discard: t('form.discard'),
      discardTitle: t('form.discardTitle'),
      discardBody: t('form.discardBody'),
      checkFields: t('form.checkFields'),
      optionsFailed: t('form.optionsFailed'),
      tryAgain: t('form.tryAgain'),
      showPassword: t('form.showPassword'),
      hidePassword: t('form.hidePassword'),
      chooseFile: t('form.chooseFile'),
      chooseFiles: t('form.chooseFiles'),
    },
  };
}
