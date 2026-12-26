import type { TFunction } from 'i18next';

import { formatDate } from '../../lib/format.js';
import { html, type Raw } from '../../lib/html.js';
import { todayIst } from '../notifications/notifications.dates.js';
import type { PrintSignature } from '../settings/settings.signature.service.js';

/** The company's side of the signature block of a printed document (T-6510). */
export interface SignatureBlock {
  forCompany: string;
  label: string;
  image: string | null;
  signed: string | null;
}

/** What of a company's signature shows on paper. */
export type SignatureLook = Pick<PrintSignature, 'image' | 'signedBy'>;

export interface SignatureInput {
  t: TFunction;
  company: string;
  label: string | null;
  signing: SignatureLook | undefined;
  /** Only an issued document looks signed. */
  issued: boolean;
}

export function signatureBlock({ t, company, label, signing, issued }: SignatureInput): SignatureBlock {
  return {
    forCompany: t('signature.for', { company }),
    label: label ?? t('signature.authorised'),
    image: issued ? (signing?.image ?? null) : null,
    signed: issued && signing?.signedBy ? t('signature.digital', { name: signing.signedBy, date: formatDate(todayIst()) }) : null,
  };
}

export const signatureHtml = (s: SignatureBlock): Raw => html`<div class="signature"><div>${s.forCompany}</div><div class="space">${s.image ? html`<img alt="" src="${s.image}">` : ''}</div>${s.signed ? html`<div class="signed">${s.signed}</div>` : ''}<div class="line">${s.label}</div></div>`;
