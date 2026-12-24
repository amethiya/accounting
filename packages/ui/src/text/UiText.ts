/**
 * Every piece of built-in text a `packages/ui` component can render (T-0501 D4).
 * `packages/ui` has no i18n library: each portal builds one of these from its own
 * `ui` translation namespace and hands it to `UiTextProvider`.
 *
 * Entries that interpolate values are functions, so the portal decides how a
 * sentence is assembled in each language (never concatenated here).
 */
export interface UiText {
  dialog: { close: string };
  toast: { dismiss: string; region: (values: { hotkey: string }) => string };
  spinner: { loading: string };
  select: { placeholder: string };
  combobox: {
    placeholder: string;
    loading: string;
    clearSelection: string;
    noResults: string;
  };
  search: { placeholder: string; clear: string };
  pagination: {
    label: string;
    first: string;
    previous: string;
    next: string;
    last: string;
    /** The words on the buttons; the four above are what they are called aloud. */
    firstShort: string;
    previousShort: string;
    nextShort: string;
    lastShort: string;
    rowsPerPage: string;
    summary: (values: { from: number; to: number; total: number }) => string;
    pageOf: (values: { page: number; totalPages: number }) => string;
  };
  dataTable: {
    selectPage: string;
    actions: string;
    /** `title` is the row's title text when the card layout has one. */
    moreActions: (values: { title?: string }) => string;
    empty: string;
    columns: string;
    columnsReset: string;
    totals: string;
  };
  filterBar: {
    filters: string;
    clearAll: string;
    /** The link after the tags. */
    clearTags: string;
    activeFilters: (values: { count: number }) => string;
    apply: string;
    removeFilter: string;
    /** Takes off one tag; `label` is what the tag says. */
    removeNamed: (values: { label: string }) => string;
    /** The first line of a filter's list: no filter. */
    any: string;
    /** The button of a filter that takes several choices. */
    choose: string;
  };
  multiSelect: { remove: (values: { label: string }) => string };
  emptyState: { clearFilters: string };
  skeleton: { loading: string };
  statCard: { open: (values: { label: string }) => string };
  confirmDialog: {
    confirm: string;
    cancel: string;
    typeToConfirm: (values: { text: string }) => string;
    working: string;
  };
  chart: { noData: string; dataTable: string };
  breadcrumbs: { label: string; back: (values: { label: string }) => string };
  drawer: { close: string };
  statusBadge: { active: string; inactive: string };
  commandPalette: { navigate: string; select: string; secondary: string; close: string };
  calendar: {
    /** The language tag month and day names are written in. */
    locale: string;
    open: string;
    /** Shown in an empty date field: the order day, month, year. */
    dayFirst: string;
    previousMonth: string;
    nextMonth: string;
    today: string;
    clear: string;
    anyDate: string;
    pickStart: string;
    pickEnd: string;
    range: (values: { from: string; to: string }) => string;
    since: (values: { date: string }) => string;
    until: (values: { date: string }) => string;
  };
  /** The phone form bar's button that shows the choices beside the main one. */
  formActions: { more: string; fewer: string };
  guide: { steps: string; tips: string; related: string };
  /** The reusable `Form` and its inputs. */
  form: {
    save: string;
    cancel: string;
    discard: string;
    discardTitle: string;
    discardBody: string;
    checkFields: string;
    optionsFailed: string;
    tryAgain: string;
    showPassword: string;
    hidePassword: string;
    chooseFile: string;
    chooseFiles: string;
  };
}
