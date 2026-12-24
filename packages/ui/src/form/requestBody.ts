import type { FormFieldConfig } from './types.js';

export type RequestBody = Record<string, unknown>;

/**
 * Typed values as the server expects them: blank text is `null`, a `number` input is a number, and a picked record
 * (`{ id, name }`) is its id. Everything else is sent as typed.
 */
export function toRequestBody<V extends object>(fields: readonly FormFieldConfig<V>[], values: V): RequestBody {
  const numbers = new Set<string>(fields.filter((f) => f.type === 'number').map((f) => f.name));
  return Object.fromEntries(
    Object.entries(values).map(([name, value]: [string, unknown]) => {
      if (typeof value === 'string' && value.trim() === '') return [name, null];
      if (typeof value === 'string' && numbers.has(name)) return [name, Number(value)];
      if (value !== null && typeof value === 'object' && 'id' in value) return [name, value.id];
      return [name, value];
    }),
  );
}

/** For `toBody`: checks and sends the values exactly as typed. Use it when the schema describes the form, not the request. */
export const asTyped = <V,>(values: V): V => values;

/** Same content, for the plain values a form holds. Files and other objects count as the same only when they are the same one. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, i) => sameValue(item, b[i]));
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => sameValue(a[key], b[key]));
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype;
}
