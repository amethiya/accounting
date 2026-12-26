/**
 * Barcode numbers and bars (T-6604). Pure: the same code reads a weighing-scale label on the server and draws the bars of
 * a printed label in the browser. Two kinds are drawn: EAN-13 for a 13-digit product number with a right check digit, and
 * Code 128 for anything else.
 */

const isDigits = (v: string, length: number): boolean => v.length === length && /^\d+$/.test(v);

/** The last digit of an EAN-13 number, worked out from the first twelve. */
export function ean13CheckDigit(first12: string): string {
  const sum = [...first12].reduce((s, d, i) => s + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return String((10 - (sum % 10)) % 10);
}
export const isEan13 = (code: string): boolean => isDigits(code, 13) && ean13CheckDigit(code.slice(0, 12)) === code[12];

/** Numbers a shop gives to its own goods. GS1 keeps 20 to 29 for use inside one shop; the scale uses the ones below 29. */
export const IN_STORE_PREFIX = '29';
export const inStoreNumber = (n: number): string => {
  const body = IN_STORE_PREFIX + String(n).padStart(10, '0');
  return body + ean13CheckDigit(body);
};

export interface ScaleLabelRules {
  scaleEnabled: boolean;
  scalePrefix: string;
  itemDigits: number;
  valueDigits: number;
  valueDecimals: number;
}

/** What a label from the weighing scale says, or null when the number is not one. `value` is a weight or a price. */
export function readScaleLabel(code: string, rules: ScaleLabelRules): { itemNumber: string; value: string } | null {
  if (!rules.scaleEnabled || !isEan13(code) || !code.startsWith(rules.scalePrefix)) return null;
  const at = rules.scalePrefix.length;
  const digits = code.slice(at + rules.itemDigits, at + rules.itemDigits + rules.valueDigits);
  const padded = digits.padStart(rules.valueDecimals + 1, '0');
  const whole = padded.slice(0, padded.length - rules.valueDecimals).replace(/^0+(?=\d)/, '');
  const part = rules.valueDecimals > 0 ? padded.slice(-rules.valueDecimals) : '';
  return { itemNumber: code.slice(at, at + rules.itemDigits), value: part ? `${whole}.${part}` : whole };
}

// ------------------------------------------------------------------ bars

/** Widths of the bars and spaces of each Code 128 symbol, starting with a bar. 103 to 105 start the code, 106 ends it. */
const CODE_128 =
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(
    ' ',
  );
const START_B = 104;
const START_C = 105;
const TO_C = 99;
const TO_B = 100;
const STOP = 106;

const widthsToBits = (widths: string): string => [...widths].map((w, i) => (i % 2 === 0 ? '1' : '0').repeat(Number(w))).join('');

/** Runs of four or more digits are packed two to a symbol, so long numbers stay narrow. */
function code128Symbols(text: string): number[] {
  const out: number[] = [];
  let pairs = false;
  let i = 0;
  while (i < text.length) {
    const run = /^\d+/.exec(text.slice(i))?.[0].length ?? 0;
    const even = run - (run % 2);
    if (even >= 4) {
      if (out.length === 0) out.push(START_C);
      else if (!pairs) out.push(TO_C);
      pairs = true;
      for (let k = 0; k < even; k += 2) out.push(Number(text.slice(i + k, i + k + 2)));
      i += even;
    } else {
      if (out.length === 0) out.push(START_B);
      else if (pairs) out.push(TO_B);
      pairs = false;
      out.push(text.charCodeAt(i) - 32);
      i += 1;
    }
  }
  const check = out.reduce((sum, v, k) => sum + v * Math.max(k, 1), 0) % 103;
  return [...out, check, STOP];
}

const EAN_LEFT = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
/** Which of the left six digits use the mirrored pattern; together they spell the first digit. */
const EAN_FIRST = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const flip = (bits: string): string => [...bits].map((b) => (b === '1' ? '0' : '1')).join('');

function ean13Bits(code: string): string {
  const order = EAN_FIRST[Number(code[0])]!;
  const left = [...code.slice(1, 7)].map((d, i) => (order[i] === 'L' ? EAN_LEFT[Number(d)]! : [...flip(EAN_LEFT[Number(d)]!)].reverse().join('')));
  const right = [...code.slice(7)].map((d) => flip(EAN_LEFT[Number(d)]!));
  return `101${left.join('')}01010${right.join('')}101`;
}

export interface BarcodeBars {
  format: 'ean13' | 'code128';
  /** `1` = a bar one module wide, `0` = a space. The empty margin beside the code is not part of it. */
  bits: string;
  /** Empty modules a scanner needs on each side. */
  quiet: number;
}

/** The bars for a barcode number, or null when it holds a character a barcode cannot carry. */
export function barcodeBars(code: string): BarcodeBars | null {
  if (isEan13(code)) return { format: 'ean13', bits: ean13Bits(code), quiet: 11 };
  if (!/^[\x20-\x7e]+$/.test(code)) return null;
  return { format: 'code128', bits: code128Symbols(code).map((s) => widthsToBits(CODE_128[s]!)).join(''), quiet: 10 };
}
