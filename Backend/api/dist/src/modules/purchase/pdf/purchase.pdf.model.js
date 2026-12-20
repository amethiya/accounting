import { INDIAN_STATES } from '@books/shared';
import { Decimal } from 'decimal.js';
import { amountInWords } from '../../../lib/amount-in-words.js';
import { formatAmount, formatDate, formatPercent, formatQuantity, formatRate, formatRupees } from '../../../lib/format.js';
const isZero = (amount) => !/[1-9]/.test(amount);
/** "Maharashtra (27)"; a code outside the list prints as the bare code. */
function stateText(code) {
    if (!code)
        return null;
    const state = INDIAN_STATES.find((s) => s.code === code);
    return state ? `${state.name} (${code})` : code;
}
const splitLines = (text) => (text ?? '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');
function companyParty(profile, detail) {
    const cityLine = [profile.city, profile.pincode].filter((x) => !!x).join(' ');
    return {
        name: profile.legalName ?? profile.name,
        addressLines: [profile.addressLine1, profile.addressLine2, cityLine].filter((x) => !!x && x !== ''),
        gstin: detail.recipient.gstin ?? profile.gstin,
        stateText: stateText(detail.recipient.stateCode ?? profile.stateCode),
        pan: profile.pan,
        phone: profile.phone,
        email: profile.email,
    };
}
function watermarkOf(input) {
    const { detail, print, t } = input;
    if (detail.status === 'voided')
        return t('watermark.cancelled');
    if (detail.number === null)
        return t('watermark.draft');
    const state = detail.review?.state;
    if (print.watermarkPendingReview && (state === 'submitted' || state === 'returned'))
        return t('watermark.pendingReview');
    return null;
}
function metaOf(input) {
    const { detail, t } = input;
    const rows = [];
    const add = (label, value) => {
        if (value)
            rows.push({ label, value });
    };
    const isOrder = detail.docType === 'purchase_order';
    add(t(isOrder ? 'label.purchaseOrderNumber' : 'label.debitNoteNumber'), detail.number);
    add(t('label.date'), formatDate(detail.date));
    if (isOrder && detail.expectedDate)
        add(t('label.expectedDelivery'), formatDate(detail.expectedDate));
    add(t('label.placeOfSupply'), stateText(detail.placeOfSupply));
    add(t('label.supplierReference'), detail.supplierReference);
    if (!isOrder && detail.originalBill) {
        add(t('label.originalBill'), detail.originalBill.number);
        add(t('label.supplierBillNumber'), detail.originalBill.supplierBillNumber);
        add(t('label.supplierBillDate'), formatDate(detail.originalBill.date));
        add(t('label.reason'), detail.reason);
    }
    return rows;
}
export function buildPurchasePdfModel(input) {
    const { t, detail, print, brand } = input;
    const intra = detail.taxRegime === 'intra';
    const showCess = detail.lines.some((l) => !isZero(l.cessAmount)) || !isZero(detail.totals.cessTotal);
    const showReverseCharge = detail.lines.some((l) => l.reverseCharge);
    const lines = detail.lines.map((l, i) => {
        const isQuantity = l.lineKind === 'quantity';
        const tax = new Decimal(l.cgstAmount).plus(l.sgstAmount).plus(l.igstAmount).plus(l.cessAmount);
        // A reverse-charge line's tax is payable by the recipient: the supplier's line total is the taxable value.
        const payable = new Decimal(l.taxableAmount).plus(l.reverseCharge ? 0 : tax);
        return {
            serial: String(i + 1),
            item: l.item.name,
            description: l.description,
            hsn: l.hsnCode ?? '',
            quantity: isQuantity && l.quantity !== null ? formatQuantity(l.quantity) : '',
            unit: isQuantity ? l.item.unit : '',
            rate: isQuantity && l.rate !== null ? formatRate(l.rate) : '',
            discount: isZero(l.discountAmount) ? '' : formatAmount(l.discountAmount),
            taxable: formatAmount(l.taxableAmount),
            gstRate: formatPercent(l.taxRate.appliedRate),
            first: intra ? { amount: formatAmount(l.cgstAmount), rate: formatPercent(l.cgstRate) } : { amount: formatAmount(l.igstAmount), rate: formatPercent(l.igstRate) },
            half: intra ? { amount: formatAmount(l.sgstAmount), rate: formatPercent(l.sgstRate) } : null,
            cess: formatAmount(l.cessAmount),
            reverseCharge: l.reverseCharge,
            total: formatAmount(payable.toFixed(2)),
        };
    });
    // Tax totals include reverse-charge lines; the printed tax lines are the ones the supplier is paid.
    const net = (total, rcm) => new Decimal(total).minus(rcm).toFixed(2);
    const totals = [];
    const row = (label, value, strong = false, note = false) => {
        totals.push({ label, value, strong, note });
    };
    const tt = detail.totals;
    if (!isZero(tt.discountTotal))
        row(t('totals.discount'), formatRupees(tt.discountTotal));
    row(t('totals.taxable'), formatRupees(tt.taxableTotal));
    if (intra) {
        row(t('totals.cgst'), formatRupees(net(tt.cgstTotal, tt.rcmCgst)));
        row(detail.stateHalfLabel === 'UTGST' ? t('totals.utgst') : t('totals.sgst'), formatRupees(net(tt.sgstTotal, tt.rcmSgst)));
    }
    else {
        row(t('totals.igst'), formatRupees(net(tt.igstTotal, tt.rcmIgst)));
    }
    if (showCess)
        row(t('totals.cess'), formatRupees(net(tt.cessTotal, tt.rcmCess)));
    if (!isZero(tt.roundOff))
        row(t('totals.roundOff'), formatRupees(tt.roundOff));
    row(t('totals.grandTotal'), formatRupees(tt.grandTotal), true);
    if (!isZero(tt.rcmTaxTotal))
        row(t('totals.rcmPayable'), formatRupees(tt.rcmTaxTotal), false, true);
    return {
        t,
        locale: input.locale,
        brand,
        title: t(detail.docType === 'purchase_order' ? 'title.purchaseOrder' : 'title.debitNote'),
        watermark: watermarkOf(input),
        paper: print.paperSize === 'a5' ? 'A5' : 'A4',
        logoDataUri: print.showLogo ? input.logoDataUri : null,
        from: companyParty(input.profile, detail),
        to: {
            name: detail.supplierSnapshot.name,
            addressLines: splitLines(detail.supplierSnapshot.address),
            gstin: detail.supplierSnapshot.gstin,
            stateText: stateText(detail.supplierSnapshot.stateCode),
            pan: null,
            phone: null,
            email: null,
        },
        meta: metaOf(input),
        regime: detail.taxRegime,
        firstTaxLabel: intra ? t('table.cgst') : t('table.igst'),
        halfTaxLabel: detail.stateHalfLabel === 'UTGST' ? t('table.utgst') : t('table.sgst'),
        showCess,
        showReverseCharge,
        lines,
        totals,
        amountInWords: amountInWords(tt.grandTotal),
        notes: detail.notes,
        terms: detail.terms ?? print.terms,
        signature: print.showSignature
            ? { forCompany: t('signature.for', { company: input.profile.legalName ?? input.profile.name }), label: print.signatoryLabel ?? t('signature.authorised') }
            : null,
        footer: print.footer,
    };
}
//# sourceMappingURL=purchase.pdf.model.js.map