import type { SmallBillAcceptedBody, SmallBillListQuery, SmallBillParams, SmallSupplierBody, SmallSupplierListQuery } from '@books/shared';

import * as service from './small-suppliers.service.js';
import { action } from '../../common/module-kit.js';

/** HTTP translation for paying small suppliers in time. No business rule lives here. */
export const summary = action((ctx) => service.summary(ctx));
export const bills = action<unknown, SmallBillListQuery>((ctx, { query }) => service.listBills(ctx, query));
export const suppliers = action<unknown, SmallSupplierListQuery>((ctx, { query }) => service.listSuppliers(ctx, query));
export const saveSupplier = action<{ id: string }, unknown, SmallSupplierBody>((ctx, { params, body }) => service.saveSupplier(ctx, params.id, body));
export const saveAccepted = action<SmallBillParams, unknown, SmallBillAcceptedBody>((ctx, { params, body }) => service.saveAccepted(ctx, params, body));
