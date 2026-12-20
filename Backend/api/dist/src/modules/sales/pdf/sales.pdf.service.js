import { SALES_SERIES_KEY, SALES_TYPE_FEATURE } from '@books/shared';
import { buildPdfModel } from './sales.pdf.model.js';
import { salesPdfFooter, salesPdfHtml } from './sales.pdf.template.js';
import { AppError } from '../../../common/errors.js';
import { translatorFor } from '../../../i18n/index.js';
import { renderPdf } from '../../../lib/pdf.js';
import * as brandingService from '../../branding/branding.service.js';
import * as mastersService from '../../masters/masters.service.js';
import * as settingsService from '../../settings/settings.service.js';
import * as profileService from '../../tenancy/tenancy.profile.service.js';
import * as core from '../sales.documents.service.js';
const LOGO_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
/**
 * A view-only type spec: reading a document for print needs only its type. The posting, stock and validation
 * fields belong to the issuing services (T-1302, T-1304, T-1305) and are never consulted by `getDetail` when it
 * is handed ready-made issues, so they are inert here.
 */
function viewSpec(docType) {
    return {
        docType,
        seriesKey: SALES_SERIES_KEY[docType],
        feature: SALES_TYPE_FEATURE[docType],
        requiresGstin: false,
        headerFields: { dueDate: false, salesLedger: false, validUntil: false },
        requiresPositiveTotal: false,
        direction: null,
        stock: null,
        creditLimit: false,
        reviewType: docType,
    };
}
async function logoDataUri(ctx, tenancy, hasLogo) {
    if (!hasLogo)
        return null;
    try {
        const logo = await profileService.readLogo(ctx.client, tenancy, ctx.companyId);
        if (!LOGO_TYPES.has(logo.contentType))
            return null;
        return `data:${logo.contentType};base64,${logo.bytes.toString('base64')}`;
    }
    catch (err) {
        if (err instanceof AppError && err.reason === 'COMPANY_LOGO_NOT_FOUND')
            return null;
        throw err;
    }
}
async function bankOf(ctx, id) {
    if (!id)
        return null;
    const account = await mastersService.getBankAccount(ctx.client, ctx.companyId, id);
    return { name: account.name, bankName: account.bankName, accountNumber: account.accountNumber, ifsc: account.ifsc, branch: account.branch };
}
function filenameOf(detail) {
    if (detail.number)
        return `${detail.number.replace(/[/\\]/g, '-').replace(/[^\w.-]+/g, '_')}.pdf`;
    return `draft-${detail.id.slice(0, 8)}.pdf`;
}
export async function renderSalesDocument(ctx, tenancy, docType, id, opts, log) {
    // Ready-made empty issues: a draft is printed as it is, without running the posting validation.
    const detail = await core.getDetail(ctx, viewSpec(docType), id, { issues: { blocking: [], warnings: [] } });
    if (detail.status === 'discarded')
        throw new AppError('SALES_DOCUMENT_STATE_INVALID', { status: 'discarded', action: 'printed' });
    const profile = await profileService.getProfile(ctx.client, tenancy, ctx.companyId);
    const print = await settingsService.getPrintSettings(ctx.client, ctx.companyId);
    const locale = await settingsService.getDefaultLocale(ctx.client, ctx.companyId);
    const { t, locale: chosen } = translatorFor(locale, 'documents');
    const brand = await brandingService.getDocumentBrand(ctx.client, ctx.companyId);
    const model = buildPdfModel({
        t,
        detail,
        profile,
        print,
        bank: print.showBankDetails ? await bankOf(ctx, print.bankAccount?.id) : null,
        logoDataUri: print.showLogo ? await logoDataUri(ctx, tenancy, profile.logo !== null) : null,
        brand,
        locale: chosen,
        copy: opts.copy,
    });
    const margin = model.paper === 'A5' ? '8mm' : '12mm';
    const { pdf, blockedRequests } = await renderPdf(salesPdfHtml(model), {
        format: model.paper,
        margin: { top: margin, right: margin, bottom: '16mm', left: margin },
        footerTemplate: salesPdfFooter(model),
    });
    log.debug({ docType, blockedRequests, bytes: pdf.length }, 'sales pdf rendered');
    return { pdf, filename: filenameOf(detail) };
}
//# sourceMappingURL=sales.pdf.service.js.map