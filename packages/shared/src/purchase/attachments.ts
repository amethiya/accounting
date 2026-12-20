import { z } from 'zod';

import { purchaseAttachmentView } from './common.js';

/** Purchase document attachments (T-1406). The upload is multipart (field `file`); these are the JSON shapes. */
export const PURCHASE_ATTACHMENT_CONTENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;

export const purchaseAttachmentParams = z.object({ id: z.string().uuid(), attachmentId: z.string().uuid() });
export type PurchaseAttachmentParams = z.infer<typeof purchaseAttachmentParams>;

export const purchaseAttachmentContentQuery = z.object({ download: z.enum(['0', '1']).optional() });
export type PurchaseAttachmentContentQuery = z.infer<typeof purchaseAttachmentContentQuery>;

export const purchaseAttachmentResponse = z.object({ attachment: purchaseAttachmentView });
export type PurchaseAttachmentResponse = z.infer<typeof purchaseAttachmentResponse>;

export const purchaseAttachmentListResponse = z.object({ items: z.array(purchaseAttachmentView) });
export type PurchaseAttachmentListResponse = z.infer<typeof purchaseAttachmentListResponse>;
