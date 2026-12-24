/** Where the practice's list of requests opens, with an optional preset filter (T-1813 D1). */
export const PRACTICE_REQUESTS_ROUTE = '/practice/requests';

/** Where one request opens inside a client without switching context (T-1813 D1): the client id is explicit in the URL. */
export function practiceRequestRoute(companyId: string, requestId: string): string {
  return `${PRACTICE_REQUESTS_ROUTE}/${companyId}/${requestId}`;
}
