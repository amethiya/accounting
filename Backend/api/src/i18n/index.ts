import { localeCode, type LocaleCode } from '@books/shared';
import i18next, { type TFunction } from 'i18next';

import enAudit from './locales/en/audit.json' with { type: 'json' };
import enDocuments from './locales/en/documents.json' with { type: 'json' };
import enMail from './locales/en/mail.json' with { type: 'json' };
import enReports from './locales/en/reports.json' with { type: 'json' };
import hiAudit from './locales/hi/audit.json' with { type: 'json' };
import hiDocuments from './locales/hi/documents.json' with { type: 'json' };
import hiMail from './locales/hi/mail.json' with { type: 'json' };
import hiReports from './locales/hi/reports.json' with { type: 'json' };

/**
 * Server-side i18n (T-0703 D9, brought forward from M5): the text of e-mails the
 * server itself generates. One instance, one namespace per feature, `en` as the
 * fallback (Q-LANG-05 A). The copy carries NO product or brand name (HANDOFF
 * §9.6): the backend has no brand source yet, so the subject and body name only
 * the tenant's own data (the inviter, the company or firm).
 *
 * `hi` is a copy of `en` until the Hindi pass (as T-0501); key paths are the contract.
 */
const instance = i18next.createInstance();

void instance.init({
  resources: {
    en: { audit: enAudit, mail: enMail, documents: enDocuments, reports: enReports },
    hi: { audit: hiAudit, mail: hiMail, documents: hiDocuments, reports: hiReports },
  },
  lng: 'en',
  fallbackLng: 'en',
  supportedLngs: ['en', 'hi'],
  defaultNS: 'mail',
  ns: ['mail', 'documents', 'reports', 'audit'],
  initAsync: false,
  interpolation: { escapeValue: false },
  returnNull: false,
});

export type ServerNamespace = 'mail' | 'documents' | 'reports' | 'audit';

/**
 * A translator for `locale` in namespace `ns` (default `mail`); anything unsupported or absent falls back to
 * English. `documents` (T-1307) holds the labels of printed sales documents.
 */
export function translatorFor(locale: string | null | undefined, ns: ServerNamespace = 'mail'): { t: TFunction; locale: LocaleCode } {
  const parsed = localeCode.safeParse(locale);
  const chosen: LocaleCode = parsed.success ? parsed.data : 'en';
  return { t: instance.getFixedT(chosen, ns), locale: chosen };
}
