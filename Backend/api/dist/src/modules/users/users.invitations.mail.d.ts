import type { DocumentBrand } from '../branding/branding.service.js';
/**
 * The invitation e-mail (T-0703 D5, D9). The link keeps the token in the URL
 * FRAGMENT so it never reaches a server log or a Referer header. The copy comes
 * from the server-side i18n files and names no product or brand.
 */
export interface InvitationMailInput {
    to: string;
    token: string;
    fullName: string;
    inviterName: string;
    scopeName: string;
    roleNames: string[];
    locale: string | null;
    expiresAt: Date;
    /** T-2303: the brand of the invitation's scope (its partner's, else the platform default). */
    brand: DocumentBrand;
}
export declare function acceptLink(token: string, partnerSlug?: string | null): string;
export declare function renderInvitationEmail(input: InvitationMailInput): {
    to: string;
    subject: string;
    text: string;
    html: string;
    fromName: string;
};
