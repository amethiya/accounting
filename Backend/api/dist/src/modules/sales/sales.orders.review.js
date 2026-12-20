import { issue, CHALLAN_SPEC, QUOTATION_SPEC, SALES_ORDER_SPEC } from './sales.orders.service.js';
import { registerSalesReviewType } from './sales.review-adapter.js';
import * as inventoryService from '../inventory/inventory.service.js';
/**
 * T-1304 D3: registers the three non-posting sales types with the review engine through the T-1303
 * factory. Numbered on submit; approval IS the issue (`-> approved`, no voucher: `toVoucher` is null
 * because the specs have no voucher direction). The challan writes its stock inside `issue`, in the
 * engine's transaction. Importing this module registers the adapters (the routes and the review
 * composition both import it).
 *
 * The snapshot drops the invoice-only fields (due date, sales ledger); a quotation adds its validity
 * date and a challan its godown, on the header and on every line.
 */
const NOT_POSTING = ['dueDate', 'salesLedger'];
const quotationExtension = async (_ctx, header) => ({
    omitFields: NOT_POSTING,
    fields: [{ key: 'validUntil', labelKey: 'review.quotation.field.validUntil', kind: 'date', value: header.validUntil, display: null }],
});
const orderExtension = async () => ({ omitFields: NOT_POSTING });
const challanExtension = async (ctx, header, lines) => {
    const wanted = [header.godownId, ...lines.map((l) => l.godownId)].filter((x) => !!x);
    const names = new Map((await inventoryService.getGodownsByIds(ctx, wanted)).map((g) => [g.id, g.name]));
    const nameOf = (id) => (id ? (names.get(id) ?? null) : null);
    return {
        omitFields: NOT_POSTING,
        fields: [{ key: 'godown', labelKey: 'review.delivery_challan.field.godown', kind: 'ref', value: header.godownId, display: nameOf(header.godownId) }],
        columns: [{ key: 'godown', labelKey: 'review.delivery_challan.column.godown', kind: 'ref' }],
        cells: new Map(lines.map((l) => {
            const godownId = l.godownId ?? header.godownId;
            return [l.lineNo, { godown: { value: godownId, display: nameOf(godownId) } }];
        })),
    };
};
export const quotationAdapter = registerSalesReviewType('quotation', QUOTATION_SPEC, {
    post: (ctx, id, body) => issue(ctx, QUOTATION_SPEC, id, body),
    snapshotExtension: quotationExtension,
});
export const salesOrderAdapter = registerSalesReviewType('sales_order', SALES_ORDER_SPEC, {
    post: (ctx, id, body) => issue(ctx, SALES_ORDER_SPEC, id, body),
    snapshotExtension: orderExtension,
});
export const challanAdapter = registerSalesReviewType('delivery_challan', CHALLAN_SPEC, {
    post: (ctx, id, body) => issue(ctx, CHALLAN_SPEC, id, body),
    snapshotExtension: challanExtension,
});
//# sourceMappingURL=sales.orders.review.js.map