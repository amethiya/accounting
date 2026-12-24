import { z } from 'zod';

/**
 * The shape an answer must have, as the JSON Schema every AI company accepts. Only the plain types below are allowed, every
 * field is required, and "not known" is an empty text, because optional fields and nulls are where the companies differ.
 */
export type JsonSchema = Record<string, unknown>;

export function toJsonSchema(type: z.ZodTypeAny): JsonSchema {
  const about = type.description ? { description: type.description } : {};
  if (type instanceof z.ZodObject) {
    const shape = type.shape as Record<string, z.ZodTypeAny>;
    return { type: 'object', ...about, properties: Object.fromEntries(Object.entries(shape).map(([k, v]) => [k, toJsonSchema(v)])), required: Object.keys(shape), additionalProperties: false };
  }
  if (type instanceof z.ZodArray) return { type: 'array', ...about, items: toJsonSchema(type.element as z.ZodTypeAny) };
  if (type instanceof z.ZodEnum) return { type: 'string', ...about, enum: type.options as string[] };
  if (type instanceof z.ZodString) return { type: 'string', ...about };
  if (type instanceof z.ZodNumber) return { type: type.isInt ? 'integer' : 'number', ...about };
  if (type instanceof z.ZodBoolean) return { type: 'boolean', ...about };
  throw new Error(`This type cannot be asked of an AI: ${type.constructor.name}`);
}
