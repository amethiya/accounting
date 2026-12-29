import ExcelJS from 'exceljs';

/**
 * Reads the file the government site gives back after an upload: an Excel sheet, or the JSON. Its columns have changed
 * over the years, so they are found by what they say and not by where they stand.
 */
export interface AnswerRow {
  number: string;
  docType: 'sales_invoice' | 'credit_note' | null;
  irn: string;
  ackNumber: string;
  /** `YYYY-MM-DD`. */
  ackDate: string;
  signedQr: string | null;
}
type Field = 'number' | 'type' | 'irn' | 'ackNumber' | 'ackDate' | 'signedQr';

const TITLES: Record<Field, RegExp> = {
  irn: /^(irn|irnno|irnnumber|invoicereferencenumber|invoicereferencenumberirn)$/,
  ackNumber: /^(ackno|acknumber|acknowledgementno|acknowledgmentno|acknowledgementnumber|acknowledgmentnumber)$/,
  ackDate: /^(ackdt|ackdate|acknowledgementdate|acknowledgmentdate)$/,
  number: /^(docno|documentno|documentnumber|invoiceno|invoicenumber|docnum|no)$/,
  type: /^(doctyp|doctype|documenttype|typ|documenttypecode)$/,
  signedQr: /^(signedqrcode|signedqr|qrcode|signedqrcodedata)$/,
};
const FIELDS = Object.keys(TITLES) as Field[];
const fieldOf = (title: string): Field | undefined => {
  const plain = title.toLowerCase().replace(/[^a-z]/g, '');
  return FIELDS.find((f) => TITLES[f].test(plain));
};
const IRN = /^[0-9a-f]{64}$/i;
/** Their title stands somewhere in the first rows, under a heading. */
const HEADER_ROWS = 20;
const MAX_ROWS = 10_000;

export function answerDay(text: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  const indian = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(text);
  const day = iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : indian ? `${indian[3]}-${indian[2]!.padStart(2, '0')}-${indian[1]!.padStart(2, '0')}` : null;
  return day && !Number.isNaN(Date.parse(day)) ? day : null;
}
const typeOf = (text: string): AnswerRow['docType'] => (/^(inv|tax invoice|invoice)/i.test(text) ? 'sales_invoice' : /^(crn|credit)/i.test(text) ? 'credit_note' : null);

type Raw = Partial<Record<Field, string>>;
function toRow(raw: Raw): AnswerRow | { number: string } | null {
  const get = (f: Field): string => (raw[f] ?? '').trim();
  if (!get('number')) return null;
  const ackDate = answerDay(get('ackDate'));
  if (!IRN.test(get('irn')) || !/^\d{6,20}$/.test(get('ackNumber')) || !ackDate) return { number: get('number') };
  return { number: get('number'), docType: typeOf(get('type')), irn: get('irn').toLowerCase(), ackNumber: get('ackNumber'), ackDate, signedQr: get('signedQr') || null };
}

function cell(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  // An acknowledgement number is longer than Excel shows in full, and `String` would write it as 1.12E+14.
  if (typeof value === 'number') return Number.isInteger(value) ? BigInt(value).toString() : String(value);
  if (typeof value === 'object') {
    if ('result' in value) return cell(value.result as ExcelJS.CellValue);
    if ('richText' in value) return value.richText.map((r) => r.text).join('');
    if ('text' in value) return cell(value.text as ExcelJS.CellValue);
    return '';
  }
  return value.toString();
}

async function fromExcel(bytes: Buffer): Promise<Raw[]> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes as unknown as ArrayBuffer);
  const out: Raw[] = [];
  for (const sheet of book.worksheets) {
    let columns: Map<number, Field> | null = null;
    sheet.eachRow((row, at) => {
      if (at > MAX_ROWS) return;
      if (!columns) {
        if (at > HEADER_ROWS) return;
        const found = new Map<number, Field>();
        row.eachCell((c, i) => {
          const field = fieldOf(cell(c.value));
          if (field && ![...found.values()].includes(field)) found.set(i, field);
        });
        if ([...found.values()].includes('irn') && [...found.values()].includes('number')) columns = found;
        return;
      }
      const raw: Raw = {};
      for (const [i, field] of columns) raw[field] = cell(row.getCell(i).value);
      out.push(raw);
    });
  }
  return out;
}

/** Every object that names an IRN, wherever it sits; the document's own number may be in a part beside it. */
function fromJson(text: string): Raw[] {
  const out: Raw[] = [];
  const collect = (value: object, raw: Raw, depth: number): Raw => {
    for (const [key, v] of Object.entries(value)) {
      if (v !== null && typeof v === 'object' && !Array.isArray(v) && depth < 3) collect(v as object, raw, depth + 1);
      else if (typeof v === 'string' || typeof v === 'number') {
        const field = fieldOf(key);
        if (field && raw[field] === undefined) raw[field] = String(v);
      }
    }
    return raw;
  };
  const visit = (value: unknown, depth: number): void => {
    if (value === null || typeof value !== 'object' || depth > 6) return;
    if (Array.isArray(value)) return value.slice(0, MAX_ROWS).forEach((v) => visit(v, depth + 1));
    const own = Object.entries(value);
    if (own.some(([key]) => fieldOf(key) === 'irn')) out.push(collect(value, {}, 0));
    else own.forEach(([, v]) => visit(v, depth + 1));
  };
  // A long number would lose its last digits as a number, so it is read as text.
  visit(JSON.parse(text.replace(/^\uFEFF/, '').replace(/("Ack(?:No|Number)"\s*:\s*)(\d+)/gi, '$1"$2"')), 0);
  return out;
}

/** Null when the file cannot be read or carries no e-invoice numbers. `incomplete` lists documents without a usable one. */
export async function readAnswer(bytes: Buffer): Promise<{ rows: AnswerRow[]; incomplete: string[] } | null> {
  let raw: Raw[];
  try {
    raw = bytes.subarray(0, 2).toString('latin1') === 'PK' ? await fromExcel(bytes) : fromJson(bytes.toString('utf8'));
  } catch {
    return null;
  }
  const rows = raw.map(toRow).filter((r) => r !== null);
  const good = rows.filter((r): r is AnswerRow => 'irn' in r);
  const incomplete = rows.filter((r) => !('irn' in r)).map((r) => r.number);
  return good.length + incomplete.length === 0 ? null : { rows: good, incomplete };
}
