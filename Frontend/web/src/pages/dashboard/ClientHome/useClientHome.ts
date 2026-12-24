import type { ClientHomeRequests, ClientHomeReturned, ClientHomeView, ClientRequestSummaryView } from '@books/shared';
import { useMemo } from 'react';

export type NeedsYouItem =
  | { kind: 'returned'; key: string; returned: ClientHomeReturned }
  | { kind: 'request'; key: string; request: ClientRequestSummaryView };

export interface ClientHomeModel {
  firmName: string;
  /** Returned documents plus requests waiting on the client; null when neither section is available (never a made-up number). */
  needsYou: number | null;
  /** Documents waiting with the firm plus requests waiting on the firm; null when neither section is available. */
  withAccountant: number | null;
  posted: number | null;
  items: NeedsYouItem[];
  requests: ClientHomeRequests | null;
}

const sum = (parts: (number | null)[]): number | null => {
  const known = parts.filter((p): p is number => p !== null);
  return known.length === 0 ? null : known.reduce((a, b) => a + b, 0);
};

/**
 * What the client home shows, derived from the one summary read (T-1814 D2, D3). Overdue requests come first, then the
 * returned documents (newest first, as the server sends them), then the remaining requests in the server's order.
 */
export function useClientHomeModel(home: ClientHomeView): ClientHomeModel {
  return useMemo(() => {
    const { submissions, requests } = home;
    const returned: NeedsYouItem[] = (submissions?.latestReturned ?? []).map((r) => ({ kind: 'returned', key: `returned:${r.reviewItemId}`, returned: r }));
    const asRequest = (request: ClientRequestSummaryView): NeedsYouItem => ({ kind: 'request', key: `request:${request.id}`, request });
    const top = requests?.top ?? [];
    const items = [...top.filter((r) => r.overdue).map(asRequest), ...returned, ...top.filter((r) => !r.overdue).map(asRequest)];
    return {
      firmName: home.context.managingFirm?.name ?? '',
      needsYou: sum([submissions ? submissions.returned : null, requests ? requests.counts.waitingOnMe : null]),
      withAccountant: sum([submissions ? submissions.waiting : null, requests ? requests.counts.waitingOnOther : null]),
      posted: submissions ? submissions.postedLast30 : null,
      items,
      requests,
    };
  }, [home]);
}
