import type { ReviewStatusView, SalesDocumentDetail } from '@books/shared';

import { ApiError } from '../../shared/api/client';
import { confirmInvoice, getInvoice, submitForReview } from '../../shared/api/endpoints';

export type Finish = 'confirm' | 'submit';

/** Whether this person may put a draft invoice in the books alone, only send it to a reviewer, or neither. */
export function finishKind(status: ReviewStatusView | undefined, can: (permission: string) => boolean): Finish | null {
  if (!status) return null;
  if (!status.item && status.capabilities.directPostAllowed && can('sales.approve')) return 'confirm';
  return status.capabilities.canSubmit ? 'submit' : null;
}

/** When the answer gets lost on the way, the server is asked how the invoice stands before anything is called a failure. */
export async function finishInvoice(draft: Pick<SalesDocumentDetail, 'id' | 'docType' | 'version'>, how: Finish): Promise<Finish> {
  try {
    await (how === 'confirm' ? confirmInvoice(draft.id, draft.version) : submitForReview({ documentType: draft.docType, documentId: draft.id, documentVersion: draft.version }));
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 0) throw error;
    const now = await getInvoice(draft.id);
    if (now.status === 'draft' && now.review?.state !== 'submitted') throw error;
  }
  return how;
}
