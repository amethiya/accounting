import { z } from 'zod';

import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * The invoice designer: how sales documents look when printed. Only parts a GST invoice may leave out can be
 * switched off. HSN, quantity, taxable value, tax rates and amounts, place of supply and the delivery address are
 * always printed, because the law asks for them (CGST Rules, rule 46).
 */
export const PRINT_LAYOUTS = ['classic', 'banner', 'boxed', 'minimal'] as const;
export const printLayout = z.enum(PRINT_LAYOUTS);
export type PrintLayout = z.infer<typeof printLayout>;

export const PRINT_TEXT_SIZES = ['small', 'normal', 'large'] as const;
export const printTextSize = z.enum(PRINT_TEXT_SIZES);
export type PrintTextSize = z.infer<typeof printTextSize>;

/** The parts that can be left out, in the order the designer lists them. */
export const PRINT_PARTS = [
  'companyContact',
  'companyPan',
  'customerReference',
  'itemDescription',
  /** Off: the discount column still prints when a line has a discount. */
  'emptyDiscount',
  'taxSummary',
  'amountInWords',
  'notes',
  'terms',
] as const;
export type PrintPart = (typeof PRINT_PARTS)[number];

const parts = Object.fromEntries(PRINT_PARTS.map((p) => [p, z.boolean().default(true)])) as Record<PrintPart, z.ZodDefault<z.ZodBoolean>>;

export const printDesign = z
  .object({
    layout: printLayout.default('classic'),
    /** `#RRGGBB`; null follows the app's own colour. */
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/, VALIDATION_CODES.FORMAT_INVALID).nullable().default(null),
    textSize: printTextSize.default('normal'),
    parts: z.object(parts).strict().default({}),
  })
  .strict();
export type PrintDesign = z.infer<typeof printDesign>;

/** The look the app shipped with. */
export const DEFAULT_PRINT_DESIGN: PrintDesign = printDesign.parse({});
