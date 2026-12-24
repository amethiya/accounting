/** Where one request opens (T-1811 D1). */
export function requestRoute(id: string): string {
  return `/requests/${id}`;
}

/** Where a request's linked item opens: a review document by its own page, a voucher by the voucher page; otherwise nowhere. */
export function requestLinkRoute(link: { type: string; id: string }, documentRoute: (type: string, id: string) => string | null): string | null {
  if (link.type === 'voucher') return `/accounting/vouchers/${link.id}`;
  return documentRoute(link.type, link.id);
}
