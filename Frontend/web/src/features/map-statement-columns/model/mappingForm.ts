import { submitColumnMappingBody } from '@books/shared';
import type {
  ColumnMapping,
  ColumnMappingDetails,
  StatementUploadResponse,
  SubmitColumnMappingBody,
} from '@books/shared';

import { encodeFieldIssue } from '../../../shared/i18n/index.js';

/**
 * The column-mapping step's state and rules (T-0411 WP-B, M2-D18).
 *
 * The browser never interprets a cell: every value here is a header's raw
 * TEXT (the mapping is by header text) or a choice the user made. Validation
 * mirrors `submitColumnMappingBody` from `@books/shared`, which is run as the
 * final check before anything is sent.
 */

export type MappingSheet = ColumnMappingDetails['sheets'][number];
export type MappingCandidate = MappingSheet['candidates'][number];

/** Sheet-select value meaning "every sheet whose header row matches" (`sheetName: null`). */
export const ALL_SHEETS = '__all_sheets__';
/** Select value meaning "no column" — Radix Select cannot use an empty string as an item value. */
export const NO_COLUMN = '__none__';

export type MappingFieldKey = 'date' | 'narration' | 'reference' | 'debit' | 'credit' | 'amount' | 'drCr' | 'balance';
export type AmountStyle = 'separate' | 'single';
export type AmountSign = '' | 'negative_is_debit' | 'negative_is_credit';
export type DateOrder = 'auto' | 'DMY' | 'MDY' | 'YMD';

export const MAPPING_FIELD_KEYS: readonly MappingFieldKey[] = ['date', 'narration', 'reference', 'debit', 'credit', 'amount', 'drCr', 'balance'];

export interface MappingFormState {
  /** A sheet name, `ALL_SHEETS`, or `''` for a sheet with no name (CSV). */
  sheet: string;
  headerRow: number;
  /** Chosen header TEXT per field; `''` = none. */
  columns: Record<MappingFieldKey, string>;
  amountStyle: AmountStyle;
  amountSign: AmountSign;
  dateOrder: DateOrder;
  remember: boolean;
}

export type MappingErrorKey = MappingFieldKey | 'amounts' | 'amountSign' | 'sheet';

/**
 * A form-local guidance message is a locale KEY (`statement:mapping.error.<name>`), so the pure
 * model needs no `t` (T-0504 D5); a server problem is a validation token (`useFieldErrorText`).
 */
export type MappingErrorName =
  | 'dateRequired'
  | 'narrationRequired'
  | 'amountsRequired'
  | 'amountRequired'
  | 'amountSignRequired'
  | 'invalid';
export type MappingError = { guidance: MappingErrorName } | { token: string };
export type MappingErrors = Partial<Record<MappingErrorKey, MappingError>>;

const EMPTY_COLUMNS: Record<MappingFieldKey, string> = {
  date: '',
  narration: '',
  reference: '',
  debit: '',
  credit: '',
  amount: '',
  drCr: '',
  balance: '',
};

/** The sheet whose candidates and sample rows the form shows. "All sheets" shows the first sheet's. */
export function activeSheet(request: ColumnMappingDetails, sheet: string): MappingSheet | undefined {
  if (sheet === ALL_SHEETS) return request.sheets[0];
  return request.sheets.find((candidate) => (candidate.name ?? '') === sheet) ?? request.sheets[0];
}

export function activeCandidate(sheet: MappingSheet | undefined, headerRow: number): MappingCandidate | undefined {
  return sheet?.candidates.find((candidate) => candidate.headerRow === headerRow) ?? sheet?.candidates[0];
}

/** Unique, non-blank header texts of a candidate row, in column order. */
export function headerTexts(candidate: MappingCandidate | undefined): string[] {
  if (!candidate) return [];
  const seen = new Set<string>();
  const texts: string[] = [];
  for (const header of candidate.headers) {
    if (header.trim() !== '' && !seen.has(header)) {
      seen.add(header);
      texts.push(header);
    }
  }
  return texts;
}

/** Clears every choice whose header text is not on the (new) header row. */
export function reconcile(state: MappingFormState, texts: readonly string[]): MappingFormState {
  const columns = { ...state.columns };
  for (const key of Object.keys(columns) as MappingFieldKey[]) {
    if (columns[key] !== '' && !texts.includes(columns[key])) columns[key] = '';
  }
  return { ...state, columns };
}

function rememberedMatches(remembered: ColumnMapping | null | undefined, texts: readonly string[]): number {
  if (!remembered) return 0;
  return Object.values(remembered.headers).filter((text) => typeof text === 'string' && texts.includes(text)).length;
}

/**
 * The starting state: the first sheet and its first header-row candidate
 * (or, when a remembered mapping exists, the candidate it fits best), with the
 * remembered choices applied wherever the same header text is still present.
 */
export function initialMappingState(upload: StatementUploadResponse): MappingFormState | null {
  const request = upload.mappingRequest;
  if (!request || request.sheets.length === 0) return null;
  const remembered = upload.rememberedMapping ?? null;

  const rememberedSheet = remembered?.sheetName
    ? request.sheets.find((sheet) => sheet.name === remembered.sheetName)
    : undefined;
  const sheetObj = rememberedSheet ?? request.sheets[0];
  if (!sheetObj) return null;

  let candidate = sheetObj.candidates[0];
  let bestScore = candidate ? rememberedMatches(remembered, headerTexts(candidate)) : 0;
  for (const option of sheetObj.candidates) {
    const score = rememberedMatches(remembered, headerTexts(option));
    if (score > bestScore) {
      candidate = option;
      bestScore = score;
    }
  }

  const base: MappingFormState = {
    sheet: request.sheets.length > 1 && remembered?.sheetName === null ? ALL_SHEETS : (sheetObj.name ?? ''),
    headerRow: candidate?.headerRow ?? 1,
    columns: { ...EMPTY_COLUMNS },
    amountStyle: 'separate',
    amountSign: '',
    dateOrder: 'auto',
    remember: true,
  };
  if (!remembered) return base;

  const texts = headerTexts(candidate);
  const columns = { ...EMPTY_COLUMNS };
  for (const key of Object.keys(columns) as MappingFieldKey[]) {
    const text = remembered.headers[key];
    if (text && texts.includes(text)) columns[key] = text;
  }
  return {
    ...base,
    columns,
    amountStyle: remembered.headers.amount ? 'single' : 'separate',
    amountSign: remembered.amountSign ?? '',
    dateOrder: remembered.dateOrder,
  };
}

/** Header texts already used by the fields that must stay distinct, other than `field` itself. */
export function takenByOthers(state: MappingFormState, field: MappingFieldKey): Set<string> {
  const distinct: MappingFieldKey[] = ['date', 'narration', 'debit', 'credit', 'amount'];
  const taken = new Set<string>();
  for (const key of distinct) {
    if (key !== field && state.columns[key] !== '') taken.add(state.columns[key]);
  }
  return taken;
}

/** The mapping to send, holding only the fields that apply to the chosen amount style. */
export function buildMapping(state: MappingFormState, request: ColumnMappingDetails): ColumnMapping {
  const sheet = activeSheet(request, state.sheet);
  const sheetName = state.sheet === ALL_SHEETS ? null : (sheet?.name ?? null);
  const headers: Record<string, string> = {};
  const put = (key: MappingFieldKey) => {
    if (state.columns[key] !== '') headers[key] = state.columns[key];
  };
  put('date');
  put('narration');
  put('reference');
  put('balance');
  if (state.amountStyle === 'separate') {
    put('debit');
    put('credit');
  } else {
    put('amount');
    put('drCr');
  }
  const mapping: Record<string, unknown> = { sheetName, headers, dateOrder: state.dateOrder };
  if (state.amountStyle === 'single' && state.columns.drCr === '' && state.amountSign !== '') {
    mapping.amountSign = state.amountSign;
  }
  return mapping as ColumnMapping;
}

export interface MappingValidation {
  errors: MappingErrors;
  body: SubmitColumnMappingBody | null;
}

/** Inline validation before anything is sent: friendly messages first, then the shared schema as the final word. */
export function validateMapping(state: MappingFormState, request: ColumnMappingDetails): MappingValidation {
  const errors: MappingErrors = {};
  if (state.columns.date === '') errors.date = { guidance: 'dateRequired' };
  if (state.columns.narration === '') errors.narration = { guidance: 'narrationRequired' };
  if (state.amountStyle === 'separate') {
    if (state.columns.debit === '' && state.columns.credit === '') {
      errors.amounts = { guidance: 'amountsRequired' };
    }
  } else {
    if (state.columns.amount === '') errors.amount = { guidance: 'amountRequired' };
    if (state.columns.drCr === '' && state.amountSign === '') {
      errors.amountSign = { guidance: 'amountSignRequired' };
    }
  }
  if (Object.keys(errors).length > 0) return { errors, body: null };

  const parsed = submitColumnMappingBody.safeParse({ mapping: buildMapping(state, request), remember: state.remember });
  if (!parsed.success) {
    // The shared schema's issue message is a validation code (T-0502 D7); anything else is the generic guidance.
    const message = parsed.error.issues[0]?.message;
    return { errors: { amounts: message ? { token: message } : { guidance: 'invalid' } }, body: null };
  }
  return { errors: {}, body: parsed.data };
}

/**
 * Server field problems such as `mapping.headers.date` or `mapping.amountSign`, mapped onto the form's
 * fields as validation tokens. A problem that belongs to no field is returned as `unmapped` tokens.
 * A path with no code (a legacy `fields`-only response) carries its message, shown as "invalid".
 */
export function mapServerFieldErrors(
  fields: Record<string, string[]> | undefined,
  fieldIssues: Record<string, { code: string; params?: Record<string, string | number> | undefined }[]> | undefined,
): {
  errors: MappingErrors;
  unmapped: string[];
} {
  const errors: MappingErrors = {};
  const unknown: string[] = [];
  for (const [path, messages] of Object.entries(fields ?? {})) {
    const issue = fieldIssues?.[path]?.[0];
    const message = issue ? encodeFieldIssue(issue) : (messages[0] ?? '');
    const headerKey = /^mapping\.headers\.(\w+)$/.exec(path)?.[1] as MappingFieldKey | undefined;
    if (headerKey && MAPPING_FIELD_KEYS.includes(headerKey)) {
      errors[headerKey] = { token: message };
    } else if (path === 'mapping.amountSign') {
      errors.amountSign = { token: message };
    } else if (path === 'mapping.sheetName') {
      errors.sheet = { token: message };
    } else if (path === 'mapping.headers' || path.startsWith('mapping')) {
      errors.amounts = { token: message };
    } else {
      unknown.push(message);
    }
  }
  return { errors, unmapped: unknown };
}
