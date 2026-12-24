import { resolveDynamic } from './types.js';
import type { DateRange, FieldProblem, FormFieldConfig } from './types.js';
import { normalizeDecimalInput } from '../lib/money.js';

/** Nothing filled in: blank text, no choice, an empty list or a range with no dates. */
export function isBlank(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object' && 'from' in value && 'to' in value) return !(value as DateRange).from && !(value as DateRange).to;
  return false;
}

/** Compares two amounts digit by digit, so that money never becomes a rounded JavaScript number. */
function compareFigures(a: string, b: string): number {
  const scaled = (text: string) => {
    const [whole = '0', fraction = ''] = text.replace('-', '').split('.');
    const size = BigInt(whole + fraction.padEnd(6, '0').slice(0, 6));
    return text.startsWith('-') ? -size : size;
  };
  const difference = scaled(a) - scaled(b);
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}

const DATE_TYPES = new Set(['date', 'month', 'time']);
const FIGURE_TYPES = new Set(['number', 'decimal', 'money', 'rate', 'quantity', 'percent']);

/** Checks one input against its own rules. Answers the first problem, or nothing when it is fine. */
export function checkField<V extends object>(field: FormFieldConfig<V>, values: V): FieldProblem | undefined {
  const value: unknown = values[field.name];
  const rules = field.validation ?? {};

  if (isBlank(value) || (field.type === 'checkbox' && value === false)) {
    const required = resolveDynamic(field.required, values);
    if (typeof required === 'string') return { text: required };
    if (required) {
      return { code: field.type === 'file' ? 'FILE_REQUIRED' : 'REQUIRED' };
    }
  } else if (typeof value === 'string') {
    const broken = checkText(field, value.trim());
    const message = resolveDynamic(rules.message, values);
    if (broken) return message ? { text: message } : broken;
  }

  const custom = rules.custom?.(value, values);
  return custom ? { text: custom } : undefined;
}

function checkText<V extends object>({ type, validation: rules = {} }: FormFieldConfig<V>, text: string): FieldProblem | undefined {
  if (rules.minLength !== undefined && text.length < rules.minLength) return { code: 'TOO_SHORT', params: { min: rules.minLength } };
  if (rules.maxLength !== undefined && text.length > rules.maxLength) return { code: 'TOO_LONG', params: { max: rules.maxLength } };
  if (rules.pattern && !new RegExp(rules.pattern.source, rules.pattern.flags.replace('g', '')).test(text)) return { code: 'FORMAT_INVALID' };
  if (rules.min !== undefined || rules.max !== undefined) return checkRange(type, text, rules.min, rules.max);
  return undefined;
}

function checkRange(type: string, text: string, min: string | number | undefined, max: string | number | undefined): FieldProblem | undefined {
  if (DATE_TYPES.has(type)) {
    const outside = (min !== undefined && text < String(min)) || (max !== undefined && text > String(max));
    return outside ? { code: 'DATE_INVALID' } : undefined;
  }
  if (!FIGURE_TYPES.has(type)) return undefined;
  const figure = normalizeDecimalInput(text, 6);
  if (figure === null) return { code: 'INVALID' };
  if (min !== undefined && compareFigures(figure, String(min)) < 0) return { code: 'TOO_SMALL', params: { min } };
  if (max !== undefined && compareFigures(figure, String(max)) > 0) return { code: 'TOO_LARGE', params: { max } };
  return undefined;
}
