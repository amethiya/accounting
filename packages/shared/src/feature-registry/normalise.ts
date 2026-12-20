/**
 * Phrase normalisation shared by the registry index and the query (T-4101 D7). Pure.
 * Same function for entry phrases and the typed query, so spelling variants and filler words stop mattering.
 */

const STOP_WORD_SOURCE = [
  // English
  'a', 'an', 'the', 'of', 'for', 'my', 'all', 'show', 'open', 'go', 'to', 'page', 'screen', 'where', 'is', 'how', 'do', 'i', 'me', 'in', 'and', 'please',
  // Hinglish
  'ka', 'ki', 'ke', 'ko', 'mein', 'hai', 'kaise', 'kahan', 'dikhao', 'kholo',
  // Devanagari
  'का', 'की', 'के', 'को', 'में', 'है', 'कैसे', 'कहाँ',
];

const ZERO_WIDTH = new RegExp('[\\u200b-\\u200d\\u2060\\ufeff]', 'g');
const LATIN_MARKS = /[̀-ͯ]/g;
const NUKTA = /़/g;
const CHANDRABINDU = /ँ/g;
const NON_WORD = /[^\p{L}\p{N}\p{M}\s]/gu;

/** Folding applied to both the query and the stop-word list so spelling variants (e.g. chandrabindu) match. */
function fold(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .normalize('NFD')
    .replace(LATIN_MARKS, '')
    .normalize('NFC')
    .replace(ZERO_WIDTH, '')
    .replace(NUKTA, '')
    .replace(CHANDRABINDU, 'ं')
    .replace(NON_WORD, ' ');
}

const STOP_WORDS = new Set(STOP_WORD_SOURCE.map((w) => fold(w).trim()));

function stemLatin(token: string): string {
  if (!/^[a-z]+$/.test(token)) return token;
  let t = token;
  if (t.length > 3 && t.endsWith('ies')) {
    t = `${t.slice(0, -3)}y`;
  } else if (t.length > 3 && /(?:ss|x|ch|sh|z)es$/.test(t)) {
    t = t.slice(0, -2);
  } else if (t.length > 3 && t.endsWith('s') && !t.endsWith('ss')) {
    t = t.slice(0, -1);
  }
  if (t.endsWith('ing') && t.length - 3 >= 4) t = t.slice(0, -3);
  return t;
}

/** Normalised, stop-word-free, stemmed tokens of a phrase. */
export function tokenise(input: string): string[] {
  const base = fold(input);
  const out: string[] = [];
  for (const raw of base.split(/\s+/)) {
    if (!raw || STOP_WORDS.has(raw)) continue;
    out.push(stemLatin(raw));
  }
  return out;
}

/** Tokens joined by single spaces: the canonical form compared for exact and prefix matches. */
export function normalisePhrase(input: string): string {
  return tokenise(input).join(' ');
}
