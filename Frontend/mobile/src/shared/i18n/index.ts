import i18next from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';

import en from './locales/en.json';
import hi from './locales/hi.json';
import termsEn from './locales/terms.en.json';
import termsHi from './locales/terms.hi.json';
import brandFile from '../brand/default.json';
import { formatIssueParams } from '../lib/issueParams';

export const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'hi', name: 'हिन्दी' },
] as const;
export type Language = (typeof LANGUAGES)[number]['code'];

/** Dotted keys of the app's own wording, so a typo fails the type check. Plural forms are asked for without their suffix. */
type Keys<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K extends `${infer Base}_${'one' | 'other'}` ? Base : K}` : Keys<T[K], `${P}${K}.`>;
}[keyof T & string];
export type AppKey = Keys<typeof en>;
export type Params = Record<string, string | number>;
export type T = (key: AppKey, params?: Params) => string;

const i18n = i18next.createInstance();
let productName: string = brandFile.name;

export function initI18n(language: string | null | undefined): void {
  if (i18n.isInitialized) return;
  void i18n.use(initReactI18next).init({
    lng: language === 'hi' ? 'hi' : 'en',
    fallbackLng: 'en',
    ns: ['app', ...Object.keys(termsEn)],
    defaultNS: 'app',
    resources: { en: { app: en, ...termsEn }, hi: { app: hi, ...termsHi } },
    initAsync: false,
    interpolation: { escapeValue: false, defaultVariables: { productName } },
    react: { useSuspense: false },
  });
}

/** The name the app calls itself by. Text on screen follows at once. */
export function setProductName(name: string): void {
  productName = name;
  const { interpolation } = i18n.options;
  if (!interpolation) return;
  interpolation.defaultVariables = { ...interpolation.defaultVariables, productName: name };
  i18n.emit('languageChanged', i18n.language);
}

export const currentLanguage = (): Language => (i18n.language === 'hi' ? 'hi' : 'en');
export const setLanguage = (language: Language): Promise<unknown> => i18n.changeLanguage(language);

export function useT(): { t: T; language: Language } {
  const { t, i18n: current } = useTranslation('app', { i18n });
  return { t: t as unknown as T, language: current.language === 'hi' ? 'hi' : 'en' };
}

/** Wording that only the server's reply names (`errors:reason.X`). Null when there is none, or it needs a value that was not sent. */
function lookup(key: string, params?: Params): string | null {
  if (!i18n.exists(key, params ?? {})) return null;
  const text = i18n.t(key, params ?? {}) as string;
  return text.includes('{{') ? null : text;
}

export const enumText = (name: string, value: string): string => lookup(`enums:${name}.${value}`) ?? value;

/** A label key from a review snapshot: `review.sales_invoice.field.date`. */
export const snapshotLabel = (labelKey: string): string => lookup(`review:${labelKey.replace(/^review\./, '')}`) ?? labelKey;

/** The parts of final figures that the server names by key; groups and accounts of the books come with their own name. */
export const signOffText = (part: 'subject' | 'section' | 'row' | 'status', key: string, params?: Params): string => lookup(`signOff:${part}.${key}`, params) ?? key;

/** A key of the `notifications` terms. Alerts name what happened by kind, so the key is only known at run time. */
export const alertText = (key: string, params?: Params): string | null => lookup(`notifications:${key}`, params);

/** Words the website already has for the platform team's lists and for tax notices. */
export const platformText = (key: string, params?: Params): string => lookup(`platform:${key}`, params) ?? key;
export const noticeText = (key: string, params?: Params): string => lookup(`notices:${key}`, params) ?? key;

export const yesNo = (value: 'yes' | 'no'): string => lookup(`common:${value}`) ?? value;
export const noGstText = (): string => lookup('expenses:review.gstRate.none') ?? '';

function issueText(code: string, params: Params | undefined, kind: 'blocking' | 'warning'): string {
  const shown = formatIssueParams(params);
  const warning = [`review:warning.${code}`, `accounting:warning.${code}`];
  const keys = kind === 'warning' ? [...warning, `errors:reason.${code}`] : [`errors:reason.${code}`, ...warning];
  for (const key of [...keys, `review:warningShort.${code}`]) {
    const text = lookup(key, shown);
    if (text) return text;
  }
  return lookup('review:issue.unknown') ?? code;
}

/** Why a document can't be approved. */
export const blockingText = (code: string, params?: Params): string => issueText(code, params, 'blocking');
/** What a reviewer should look at first. */
export const warningText = (code: string, params?: Params): string => issueText(code, params, 'warning');

interface FailedRequest {
  status: number;
  code: string;
  reason?: string;
  params?: Params;
}
const isFailedRequest = (error: unknown): error is FailedRequest => error instanceof Error && error.name === 'ApiError';

export function errorText(error: unknown): string {
  const unknown = lookup('errors:client.unknown') ?? '';
  if (!isFailedRequest(error)) return unknown;
  if (error.status === 0) return lookup('errors:client.network') ?? unknown;
  return (
    (error.reason ? lookup(`errors:reason.${error.reason}`, formatIssueParams(error.params)) : null) ??
    lookup(`errors:code.${error.code}`, error.params) ??
    unknown
  );
}
