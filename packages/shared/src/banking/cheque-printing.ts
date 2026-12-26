import { z } from 'zod';

/**
 * T-6509: printing on a bank's own cheque leaf. Every bank places the boxes a little differently, so a company keeps one
 * layout per bank account. All measures are millimetres from the top left corner of the leaf.
 */
const mm = (max: number) => z.number().min(0).max(max);

export const chequeLayout = z
  .object({
    width: z.number().min(100).max(300),
    height: z.number().min(50).max(150),
    /** `spacing` is the distance from one box of DDMMYYYY to the next. */
    date: z.object({ x: mm(300), y: mm(150), spacing: z.number().min(1).max(15) }).strict(),
    payee: z.object({ x: mm(300), y: mm(150), width: z.number().min(10).max(300) }).strict(),
    /** The second line starts at `secondX`, `lineGap` below the first. */
    words: z.object({ x: mm(300), y: mm(150), width: z.number().min(10).max(300), secondX: mm(300), lineGap: z.number().min(3).max(20) }).strict(),
    amount: z.object({ x: mm(300), y: mm(150) }).strict(),
    /** The "A/C payee" lines. */
    crossing: z.object({ x: mm(300), y: mm(150) }).strict(),
    /** Points. */
    fontSize: z.number().min(6).max(20),
  })
  .strict();
export type ChequeLayout = z.infer<typeof chequeLayout>;

/** A starting point for the common leaf size. A bank's own leaf can differ, so the screen asks for a trial print first. */
export const DEFAULT_CHEQUE_LAYOUT: ChequeLayout = {
  width: 203,
  height: 93,
  date: { x: 157, y: 8, spacing: 5 },
  payee: { x: 22, y: 21, width: 140 },
  words: { x: 34, y: 30, width: 120, secondX: 12, lineGap: 8 },
  amount: { x: 160, y: 37 },
  crossing: { x: 8, y: 6 },
  fontSize: 11,
};

export const chequeLayoutView = z.object({ bankAccountId: z.string().uuid(), layout: chequeLayout, /** False while the company still uses the starting layout. */ saved: z.boolean() });
export type ChequeLayoutView = z.infer<typeof chequeLayoutView>;

export const chequeLayoutParams = z.object({ bankAccountId: z.string().uuid() });
export const chequeLayoutBody = z.object({ layout: chequeLayout }).strict();
export type ChequeLayoutBody = z.infer<typeof chequeLayoutBody>;

export const CHEQUE_PAYEE_MAX = 120;
export const chequePrintBody = z.object({ payee: z.string().trim().min(1).max(CHEQUE_PAYEE_MAX), accountPayee: z.boolean() }).strict();
export type ChequePrintBody = z.infer<typeof chequePrintBody>;

export const chequePrintView = z.object({
  chequeNumber: z.string(),
  date: z.string(),
  amount: z.string(),
  words: z.string(),
  /** What the payee line starts with; the person can change it. */
  payee: z.string(),
  bankAccount: z.object({ id: z.string().uuid(), name: z.string() }).nullable(),
  layoutSaved: z.boolean(),
  /** Newest first. A cheque printed twice is worth a second look. */
  prints: z.array(z.object({ at: z.string(), by: z.string().nullable(), payee: z.string() })),
});
export type ChequePrintView = z.infer<typeof chequePrintView>;
