import { type LocaleCode } from '@books/shared';
import { type TFunction } from 'i18next';
export type ServerNamespace = 'mail' | 'documents' | 'reports' | 'audit';
/**
 * A translator for `locale` in namespace `ns` (default `mail`); anything unsupported or absent falls back to
 * English. `documents` (T-1307) holds the labels of printed sales documents.
 */
export declare function translatorFor(locale: string | null | undefined, ns?: ServerNamespace): {
    t: TFunction;
    locale: LocaleCode;
};
