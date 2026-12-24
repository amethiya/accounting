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

/** The module part of an action: `banking.document.posted` -> `banking`. */
export function actionModule(action: string): string {
  const dot = action.indexOf('.');
  return dot < 0 ? action : action.slice(0, dot);
}

/** Flat translation key for an action (dots would nest the JSON): `sales.document.posted` -> `sales_document_posted`. */
function actionKey(action: string): string {
  return action.replace(/\./g, '_');
}

export interface AuditLabels {
  area: (prefix: string) => string;
  action: (action: string) => string;
  entityType: (type: string | null) => string;
  /** A field path: the first segment is labelled, any nested remainder (`[0].amount`) is kept as recorded. */
  field: (field: string) => string;
}

export function useAuditLabels(): AuditLabels {
  const { t, i18n } = useAppTranslation('audit');
  const dt = t as unknown as DynamicT;
  const area = useCallback((prefix: string) => dt(`audit:area.${prefix}`, { defaultValue: humanise(prefix) }), [dt]);
  const action = useCallback(
    (value: string) => {
      const key = `audit:action.${actionKey(value)}`;
      if (i18n.exists(key)) return dt(key, { defaultValue: humanise(value) });
      const dot = value.indexOf('.');
      if (dot < 0) return humanise(value);
      // Unknown action: module label + humanised verb, e.g. "Banking · document posted".
      const verb = humanise(value.slice(dot + 1)).toLowerCase();
      return `${area(value.slice(0, dot))} · ${verb}`;
    },
    [dt, area, i18n],
  );
  const entityType = useCallback(
    (type: string | null) => (type ? dt(`audit:entity.${type}`, { defaultValue: humanise(type) }) : '-'),
    [dt],
  );
  const field = useCallback(
    (name: string) => {
      const match = /^([^.[\]]+)(.*)$/.exec(name);
      const head = match?.[1] ?? name;
      const rest = match?.[2] ?? '';
      return `${dt(`audit:field.${head}`, { defaultValue: humanise(head) })}${rest}`;
    },
    [dt],
  );
  return useMemo(() => ({ area, action, entityType, field }), [area, action, entityType, field]);
}
