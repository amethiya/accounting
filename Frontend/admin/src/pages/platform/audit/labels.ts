import { useCallback, useMemo } from 'react';

import { useAppTranslation } from '../../../shared/i18n/index.js';

/** `t` for keys only known at runtime. Every call passes a `defaultValue`, so a missing key renders a readable fallback. */
type DynamicT = (key: string, options?: object) => string;

/** `legalName` / `sales_document` / `document posted` -> "Legal name" / "Sales document". Sentence case. */
export function humanise(raw: string): string {
  const words = raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_.\-\s]+/g, ' ')
    .trim()
    .toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : raw;
}

/** Flat translation key for an action (dots would nest the JSON): `branding.brand.created` -> `branding_brand_created`. */
function actionKey(action: string): string {
  return action.replace(/\./g, '_');
}

export interface AuditLabels {
  action: (action: string) => string;
  entityType: (type: string | null) => string;
  scope: (scopeType: string) => string;
  /** A field path: the first segment is labelled, any nested remainder (`[0].amount`) is kept as recorded. */
  field: (field: string) => string;
}

/** Own copy of the label helpers: the admin portal does not import from the web portal (T-4721 D6). */
export function useAuditLabels(): AuditLabels {
  const { t, i18n } = useAppTranslation('audit');
  const dt = t as unknown as DynamicT;
  const action = useCallback(
    (value: string) => {
      const key = `audit:action.${actionKey(value)}`;
      if (i18n.exists(key)) return dt(key, { defaultValue: humanise(value) });
      const dot = value.indexOf('.');
      if (dot < 0) return humanise(value);
      // Unknown action: module label + humanised verb, e.g. "Banking · document posted".
      const module = value.slice(0, dot);
      return `${dt(`audit:area.${module}`, { defaultValue: humanise(module) })} · ${humanise(value.slice(dot + 1)).toLowerCase()}`;
    },
    [dt, i18n],
  );
  const entityType = useCallback(
    (type: string | null) => (type ? dt(`audit:entity.${type}`, { defaultValue: humanise(type) }) : '-'),
    [dt],
  );
  const scope = useCallback((scopeType: string) => dt(`audit:scope.${scopeType}`, { defaultValue: humanise(scopeType) }), [dt]);
  const field = useCallback(
    (name: string) => {
      const match = /^([^.[\]]+)(.*)$/.exec(name);
      const head = match?.[1] ?? name;
      const rest = match?.[2] ?? '';
      return `${dt(`audit:field.${head}`, { defaultValue: humanise(head) })}${rest}`;
    },
    [dt],
  );
  return useMemo(() => ({ action, entityType, scope, field }), [action, entityType, scope, field]);
}

/** `dd-MM-yyyy HH:mm` in Asia/Kolkata, through `Intl` so the digits follow the UI language. */
export function formatAuditTime(iso: string, language: string, withSeconds = false): string {
  const locale = language === 'hi' ? 'hi-IN' : 'en-IN';
  const parts = new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' as const } : {}),
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const time = `${get('hour')}:${get('minute')}${withSeconds ? `:${get('second')}` : ''}`;
  return `${get('day')}-${get('month')}-${get('year')} ${time}`;
}
