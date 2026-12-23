import { BOOK_IMPORT_BUSY } from '@books/shared';
import type { BookImportStatus, ImportPurpose } from '@books/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  bookImportKeys,
  confirmBookImport,
  discardBookImport,
  getBookImport,
  listBookImportRows,
  listBookImports,
  putBookImportMapping,
  undoBookImport,
  uploadBookImport,
} from '../../../shared/api/imports.js';
import type { BookImportRowsParams } from '../../../shared/api/imports.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';

const POLL_MS = 2000;
export const isBookImportBusy = (status: BookImportStatus | undefined): boolean => status !== undefined && BOOK_IMPORT_BUSY.includes(status);

export function useBookImports(purpose: ImportPurpose, page: number, pageSize: number) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('imports.view');
  return useQuery({
    queryKey: bookImportKeys.list(companyKey, purpose, page, pageSize),
    queryFn: ({ signal }) => listBookImports({ purpose, page, pageSize }, signal),
    enabled: allowed && companyKey !== '',
    staleTime: 0,
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (query.state.data?.data.some((i) => isBookImportBusy(i.status)) ? POLL_MS * 2 : false),
  });
}

/** One import; re-read every 2 seconds while the server works on it. */
export function useBookImport(id: string) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('imports.view');
  return useQuery({
    queryKey: bookImportKeys.one(companyKey, id),
    queryFn: ({ signal }) => getBookImport(id, signal),
    enabled: allowed && companyKey !== '' && id !== '',
    staleTime: 0,
    refetchInterval: (query) => (isBookImportBusy(query.state.data?.status) ? POLL_MS : false),
  });
}

export function useBookImportRows(id: string, version: number, params: BookImportRowsParams) {
  const companyKey = useCompanyKey();
  const allowed = usePermission('imports.view');
  return useQuery({
    queryKey: bookImportKeys.rows(companyKey, id, version, params),
    queryFn: ({ signal }) => listBookImportRows(id, params, signal),
    enabled: allowed && companyKey !== '' && id !== '',
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
}

function useBookImportMutation<V, R>(send: (variables: V) => Promise<R>) {
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  return useMutation({
    mutationFn: send,
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: bookImportKeys.company(companyKey) });
    },
  });
}

export const useUploadBookImport = () => useBookImportMutation(uploadBookImport);
export const useSaveBookImportAnswers = (id: string) => useBookImportMutation((body: Parameters<typeof putBookImportMapping>[1]) => putBookImportMapping(id, body));
export const useConfirmBookImport = (id: string) => useBookImportMutation((body: Parameters<typeof confirmBookImport>[1]) => confirmBookImport(id, body));
export const useDiscardBookImport = (id: string) => useBookImportMutation(() => discardBookImport(id));
export const useUndoBookImport = (id: string) => useBookImportMutation((body: Parameters<typeof undoBookImport>[1]) => undoBookImport(id, body));
