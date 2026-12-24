import { z } from 'zod';

/**
 * Batches and serial numbers. A "lot" is one batch of an item, or one single unit when the item is
 * tracked by serial number (a lot with a quantity of 1). `items.tracking` says which of the two applies.
 */
export const ITEM_TRACKING = ['none', 'batch', 'serial'] as const;
export const itemTracking = z.enum(ITEM_TRACKING);
export type ItemTracking = z.infer<typeof itemTracking>;
