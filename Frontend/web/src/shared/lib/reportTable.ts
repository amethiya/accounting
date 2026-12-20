/**
 * Class recipes of a report table (design system sections 6 and 10, report recipe): `xs` uppercase
 * headers on `surfaceMuted`, subtotal rows semibold, a grand-total row closed by a double rule
 * (two `borderStrong` borders), opening and closing rows on `surfaceMuted`. Tokens only.
 */
/** Scrolls inside its own box (T-4218 D7); `ReportScroll` sizes it to the viewport. */
export const REPORT_WRAP = 'overflow-auto rounded-lg border border-border bg-surface shadow-card';
export const REPORT_TABLE = 'w-full border-collapse text-sm';
export const REPORT_THEAD = 'bg-surface-muted [&_th]:sticky [&_th]:top-0 [&_th]:z-[2] [&_th]:bg-surface-muted';
export const REPORT_TH = 'px-3 py-2.5 text-xs font-medium uppercase tracking-wide text-text-muted';
export const REPORT_TH_STICKY = `${REPORT_TH} sticky left-0 z-[1] bg-surface-muted`;
export const REPORT_ROW = 'border-t border-border hover:bg-surface-muted';
/** The grand total: bold on `surfaceMuted`, closed by a double rule drawn with two borders. */
export const REPORT_TFOOT =
  'bg-surface-muted font-semibold [&_th]:sticky [&_th]:bottom-0 [&_th]:z-[2] [&_td]:sticky [&_td]:bottom-0 [&_td]:z-[1] [&_td]:bg-surface-muted [&>tr:first-child>*]:border-y-[3px] [&>tr:first-child>*]:border-double [&>tr:first-child>*]:border-border-strong';
export const REPORT_NUM = 'px-3 py-2 text-right tabular-nums';
/** An opening or closing balance row. */
export const REPORT_BALANCE_ROW = 'border-t border-border bg-surface-muted font-medium';
