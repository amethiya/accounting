import type { CompanyProfile, PrintView } from '@books/shared';
import type { TFunction } from 'i18next';
import type { PoolClient } from 'pg';

import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { translatorFor } from '../../i18n/index.js';
import * as brandingService from '../branding/branding.service.js';
import * as settingsService from '../settings/settings.service.js';
import { signatureForPrint, type PrintSignature } from '../settings/settings.signature.service.js';
import * as profileService from '../tenancy/tenancy.profile.service.js';

/** The company's side of every printed page: its details, logo, language, colours, print settings and signature. */
export interface Letterhead {
  t: TFunction;
  locale: string;
  profile: CompanyProfile;
  print: PrintView;
  brand: brandingService.DocumentBrand;
  logoDataUri: string | null;
  signing: PrintSignature;
}

const LOGO_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

async function logoOf(client: PoolClient, tenancy: TenancyContext, companyId: string): Promise<string | null> {
  try {
    const logo = await profileService.readLogo(client, tenancy, companyId);
    return LOGO_TYPES.has(logo.contentType) ? `data:${logo.contentType};base64,${logo.bytes.toString('base64')}` : null;
  } catch (err) {
    if (err instanceof AppError && err.reason === 'COMPANY_LOGO_NOT_FOUND') return null;
    throw err;
  }
}

/** `print` replaces the saved print settings, for a preview of choices not saved yet. */
export async function letterhead(ctx: { client: PoolClient; companyId: string }, tenancy: TenancyContext, print?: PrintView): Promise<Letterhead> {
  const profile = await profileService.getProfile(ctx.client, tenancy, ctx.companyId);
  const { t, locale } = translatorFor(await settingsService.getDefaultLocale(ctx.client, ctx.companyId), 'documents');
  const chosen = print ?? (await settingsService.getPrintSettings(ctx.client, ctx.companyId));
  return {
    t,
    locale,
    profile,
    print: chosen,
    brand: await brandingService.getDocumentBrand(ctx.client, ctx.companyId),
    logoDataUri: chosen.showLogo && profile.logo !== null ? await logoOf(ctx.client, tenancy, ctx.companyId) : null,
    signing: await signatureForPrint(ctx.client, ctx.companyId),
  };
}

/** The name of a downloaded document: its number, or a short id while it has none. */
export const pdfFilename = (number: string | null, id: string): string => (number ? `${number.replace(/[/\\]/g, '-').replace(/[^\w.-]+/g, '_')}.pdf` : `draft-${id.slice(0, 8)}.pdf`);
