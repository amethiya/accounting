/**
 * Pseudo-localisation (T-0501 D7): accents the vowels, wraps the text in brackets and pads
 * it by about 30%, so a string that never went through a translation file stands out as
 * plain text, and layouts meet longer wording early.
 *
 * It runs over the English resource bundle when the pseudo locale loads, never over a
 * translated result. That keeps interpolated data (money, names, dates) untouched
 * (T-0501 AC 18), which a post-processor running after interpolation could not do.
 * `{{vars}}`, `<0>tags</0>` and `$t(nested)` pass through unchanged.
 */

const ACCENTS: Record<string, string> = {
  a: 'à', e: 'é', i: 'ï', o: 'ô', u: 'ü', y: 'ý',
  A: 'Â', E: 'Ë', I: 'Î', O: 'Ö', U: 'Û', Y: 'Ý',
};

const PROTECTED = /(\{\{[^}]*\}\}|<[^>]+>|\$t\([^)]*\))/g;

export function pseudoLocalize(value: string): string {
  const parts = value.split(PROTECTED);
  let letters = 0;
  const accented = parts
    .map((part, index) => {
      if (index % 2 === 1) return part; // a protected token
      letters += part.length;
      return part.replace(/[aeiouyAEIOUY]/g, (ch) => ACCENTS[ch] ?? ch);
    })
    .join('');
  const padding = '~'.repeat(Math.ceil(letters * 0.3));
  return `⟦${accented}${padding}⟧`;
}

export type ResourceTree = { [key: string]: string | ResourceTree };

/** Pseudo-localises every string in a (nested) resource bundle. */
export function pseudoBundle(tree: ResourceTree): ResourceTree {
  const out: ResourceTree = {};
  for (const [key, value] of Object.entries(tree)) {
    out[key] = typeof value === 'string' ? pseudoLocalize(value) : pseudoBundle(value);
  }
  return out;
}
