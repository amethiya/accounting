import { z } from 'zod';

import { masterBaseFields, masterListQuery } from './common.js';

/** Two lists an item can be sorted by. They work the same way; an item may be in one of each. */
export const itemGroupKind = z.enum(['group', 'category']);
export type ItemGroupKind = z.infer<typeof itemGroupKind>;

export const listItemGroupsQuery = masterListQuery.extend({ kind: itemGroupKind.optional() });
export type ListItemGroupsQuery = z.infer<typeof listItemGroupsQuery>;

export const itemGroupResponse = z.object({
  ...masterBaseFields,
  kind: itemGroupKind,
  name: z.string(),
  itemCount: z.number().int(),
});
export type ItemGroupResponse = z.infer<typeof itemGroupResponse>;

const name = z.string().trim().min(1).max(80);

export const createItemGroupBody = z.object({ kind: itemGroupKind.default('group'), name }).strict();
export type CreateItemGroupBody = z.infer<typeof createItemGroupBody>;

export const updateItemGroupBody = z.object({ name: name.optional() }).strict();
export type UpdateItemGroupBody = z.infer<typeof updateItemGroupBody>;
