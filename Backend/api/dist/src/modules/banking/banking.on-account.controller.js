import { policyCtxOf } from './banking.documents.controller.js';
import * as service from './banking.on-account.service.js';
import { bankingCtxOf } from './banking.settlements.controller.js';
import { HTTP_STATUS } from '../../common/http.js';
import * as reviewService from '../review/review.service.js';
export { companyGuard } from './banking.settlements.controller.js';
export async function list(request, reply) {
    const ctx = await bankingCtxOf(request);
    await reply.status(HTTP_STATUS.OK).send(await service.listOnAccount(ctx, request.query));
}
export async function detail(request, reply) {
    const ctx = await bankingCtxOf(request);
    const { voucherId } = request.params;
    await reply.status(HTTP_STATUS.OK).send(await service.getVoucherSettlements(ctx, voucherId));
}
/** `banking.edit`; matching posted money is a posted change in a practice-controlled company (D5, Q-REV-19 A). */
export async function put(request, reply) {
    const ctx = await bankingCtxOf(request);
    const { voucherId } = request.params;
    await reviewService.assertPostedChangeAllowed(policyCtxOf(ctx), await service.settlementDocType(ctx, voucherId));
    await reply.status(HTTP_STATUS.OK).send(await service.putVoucherSettlements(ctx, voucherId, request.body));
}
//# sourceMappingURL=banking.on-account.controller.js.map