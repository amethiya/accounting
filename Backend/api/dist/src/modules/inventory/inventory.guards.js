import { quantityOnHand } from './inventory.ledger.js';
import * as repo from './inventory.repository.js';
import { AppError } from '../../common/errors.js';
import * as accountingService from '../accounting/accounting.service.js';
import * as mastersService from '../masters/masters.service.js';
/**
 * T-1201 D12: the item-change guard. Inventory registers it with masters (a hook,
 * because masters -> inventory -> masters would be a cycle):
 *   - an item with live movements cannot become a service;
 *   - an item cannot be deactivated while its quantity on hand (every date) is not zero;
 *   - the opening stock and its rate are frozen once the period lock reaches the books
 *     start date (mirrors the ledger opening-balance lock, T-0801 D8).
 */
const ALL_DATES = '9999-12-31';
export const itemChangeGuard = async (ctx, change) => {
    const invCtx = { client: ctx.client, companyId: ctx.companyId, actor: { userId: ctx.actor.userId ?? '' } };
    const itemId = change.existing.id;
    if (change.itemType === 'service') {
        const withMovements = await repo.findItemIdsWithMovements(ctx.client, ctx.companyId, [itemId]);
        if (withMovements.length > 0)
            throw new AppError('INVENTORY_ITEM_HAS_MOVEMENTS');
    }
    if (change.status === 'inactive' && change.existing.itemType === 'goods') {
        const [row] = await quantityOnHand(invCtx, { itemIds: [itemId], asOf: ALL_DATES });
        if (row && !isZero(row.quantity))
            throw new AppError('INVENTORY_ITEM_HAS_STOCK');
    }
    if (change.openingStock !== undefined || change.openingStockRate !== undefined) {
        const settings = await accountingService.getSettings(invCtx);
        if (settings.lockedThrough !== null && settings.lockedThrough >= settings.booksStartDate) {
            throw new AppError('ACCOUNTING_BOOKS_START_LOCKED');
        }
    }
};
function isZero(quantity) {
    return /^-?0+(\.0+)?$/.test(quantity);
}
mastersService.registerItemChangeGuard(itemChangeGuard);
//# sourceMappingURL=inventory.guards.js.map