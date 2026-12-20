import { AppError } from '../../common/errors.js';
import * as mastersService from '../masters/masters.service.js';
export async function createStockItem(client, companyId, body, actor) {
    return mastersService.createItem(client, companyId, { ...body, itemType: 'goods' }, actor);
}
export async function updateStockItem(client, companyId, id, body, actor) {
    const existing = await mastersService.getItem(client, companyId, id);
    if (existing.itemType !== 'goods')
        throw new AppError('INVENTORY_ITEM_NOT_STOCKABLE', { item: existing.name });
    return mastersService.updateItem(client, companyId, id, body, actor);
}
//# sourceMappingURL=inventory.items.service.js.map