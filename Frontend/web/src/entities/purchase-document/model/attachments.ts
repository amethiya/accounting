import { PURCHASE_ATTACHMENT_CONTENT_TYPES } from '@books/shared';
import type { PurchaseAttachmentView } from '@books/shared';
import { useQuery } from '@tanstack/react-query';

import { listPurchaseAttachments, purchaseKeys } from '../../../shared/api/purchase.js';
import { useCompanyKey } from '../../../shared/hooks/useCompanyKey.js';

/** The limits the server enforces (T-1406 D2); the client checks them first only to answer instantly. The server stays the authority. */
export const ATTACHMENT_MAX_FILES = 5;
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_MAX_MB = 10;
export const ATTACHMENT_ACCEPT = PURCHASE_ATTACHMENT_CONTENT_TYPES.join(',');

/** DOM id of the attachments section, so the list's paper-clip can link to it (`#attachments`). */
export const ATTACHMENTS_ANCHOR = 'attachments';

export function isAcceptedAttachmentType(contentType: string): boolean {
  return (PURCHASE_ATTACHMENT_CONTENT_TYPES as readonly string[]).includes(contentType);
}

export function isImageAttachment(contentType: string): boolean {
  return contentType.startsWith('image/');
}

/** The live attachments of one purchase document (`purchase.view`). `companyId` is the review screen's client. */
export function usePurchaseAttachments(documentId: string | null, companyId?: string) {
  const sessionKey = useCompanyKey();
  const companyKey = companyId ?? sessionKey;
  return useQuery<PurchaseAttachmentView[]>({
    queryKey: purchaseKeys.attachments(companyKey, documentId ?? ''),
    queryFn: ({ signal }) => listPurchaseAttachments(documentId as string, signal, companyId),
    enabled: documentId !== null && companyKey !== '',
    staleTime: 0,
  });
}
