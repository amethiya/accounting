import type { AnyT } from '../../../shared/i18n/index.js';

type DynamicT = (key: string, options?: object) => string;

/** The text of a non-blocking server warning (`accounting:warning.<CODE>`). A code with no entry reads as the generic wording. */
export function warningText(t: AnyT, warning: { code: string; params?: Record<string, string | number> | undefined }): string {
  const dyn = t as unknown as DynamicT;
  return dyn(`accounting:warning.${warning.code}`, { defaultValue: dyn('accounting:warning.unknown'), ...(warning.params ?? {}) });
}
