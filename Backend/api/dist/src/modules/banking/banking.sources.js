import { BANKING_BOUNCE_VOUCHER_SOURCE, BANKING_VOUCHER_SOURCE } from '@books/shared';
import { registerVoucherSource } from '../accounting/accounting.service.js';
/**
 * T-1601 D3: voucher sources owned by banking (T-0801 D13: only the owning module voids its vouchers).
 * `banking_document` is the receipt, payment or contra voucher; `cheque_bounce` is the reversal voucher of a
 * bounced cheque (T-1606, registered now and unused until then). Imported by `banking.routes.ts` at load.
 */
registerVoucherSource(BANKING_VOUCHER_SOURCE, { ownerModule: 'banking' });
registerVoucherSource(BANKING_BOUNCE_VOUCHER_SOURCE, { ownerModule: 'banking' });
//# sourceMappingURL=banking.sources.js.map