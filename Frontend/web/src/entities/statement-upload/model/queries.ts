import type { StatementUploadResponse, StatementUploadStatus } from '@books/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { getStatementUpload, keepPreviousStatementData, listStatementUploads, statementKeys } from '../../../shared/api/statement.js';
import type { StatementUploadsQuery } from '../../../shared/api/statement.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/** U4: an in-flight upload is polled every 3 s, and polling stops at any settled state. */
export const UPLOAD_POLL_INTERVAL_MS = 3000;

export function isUploadInFlight(status: StatementUploadStatus): boolean {
  return status === 'queued' || status === 'processing';
}

/** The uploads list. Refetches every 3 s only while at least one row on the page is still being read. */
export function useStatementUploads(query: StatementUploadsQuery) {
  const companyKey = useCompanyKey();
  return useQuery({
    queryKey: statementKeys.uploads(companyKey, query),
    queryFn: () => listStatementUploads(query),
    placeholderData: keepPreviousStatementData(companyKey),
    refetchInterval: (q) =>
      q.state.data?.data.some((upload) => isUploadInFlight(upload.status)) ? UPLOAD_POLL_INTERVAL_MS : false,
  });
}

/**
 * One upload by id (`null` while no panel is open). Polls every 3 s while
 * `queued` or `processing`, and stops at `needs_mapping`, `parsed`, `failed`
 * and `discarded`. When it reaches `parsed` every statement query is
 * invalidated, so the tables and the summary pick the new rows up.
 */
export function useStatementUpload(id: string | null) {
  const companyKey = useCompanyKey();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: statementKeys.upload(companyKey, id ?? ''),
    queryFn: () => getStatementUpload(id as string),
    enabled: id !== null,
    refetchInterval: (q) => {
      const status = q.state.data?.status;
      return status && isUploadInFlight(status) ? UPLOAD_POLL_INTERVAL_MS : false;
    },
  });

  const status = query.data?.status;
  const previous = useRef<{ id: string | null; status: StatementUploadStatus | undefined }>({ id, status: undefined });
  useEffect(() => {
    const before = previous.current;
    if (before.id === id && before.status && isUploadInFlight(before.status) && status === 'parsed') {
      void queryClient.invalidateQueries({ queryKey: statementKeys.all(companyKey) });
    }
    previous.current = { id, status };
  }, [id, status, queryClient, companyKey]);

  return query;
}

export type { StatementUploadResponse };
