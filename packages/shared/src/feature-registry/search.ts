import { categoryOrder } from './categories.js';
import { normalisePhrase, tokenise } from './normalise.js';
import { FEATURE_LANGUAGES } from './types.js';
import type { FeatureEntry, FeatureLanguage } from './types.js';

export type MatchField = 'title' | 'synonym' | 'keyword' | 'description';

interface IndexedPhrase {
  text: string;
  language: FeatureLanguage;
  field: MatchField;
  joined: string;
  tokens: string[];
}

export interface FeatureIndex {
  items: { entry: FeatureEntry; phrases: IndexedPhrase[] }[];
}

export interface FeatureHit {
  entry: FeatureEntry;
  score: number;
  matched: { text: string; language: FeatureLanguage; field: MatchField };
}

export interface SearchResult {
  exact: boolean;
  total: number;
  hits: FeatureHit[];
}

export interface SearchOptions {
  language: FeatureLanguage;
  /** Applied before scoring. */
  isVisible?: (entry: FeatureEntry) => boolean;
  limit?: number;
}

/** Precomputes normalised phrases from every language, so "khata" finds a feature on the English screen. */
export function buildFeatureIndex(entries: readonly FeatureEntry[]): FeatureIndex {
  const items = entries.map((entry) => {
    const phrases: IndexedPhrase[] = [];
    for (const language of FEATURE_LANGUAGES) {
      const t = entry.text[language];
      const add = (text: string, field: MatchField) => {
        const tokens = tokenise(text);
        if (tokens.length) phrases.push({ text, language, field, joined: tokens.join(' '), tokens });
      };
      add(t.title, 'title');
      for (const s of t.synonyms) add(s, 'synonym');
      for (const k of t.keywords ?? []) add(k, 'keyword');
      add(t.description, 'description');
    }
    return { entry, phrases };
  });
  return { items };
}

/** Optimal string alignment (Damerau) distance, bounded: returns max+1 when exceeded. */
function osa(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const la = a.length;
  const lb = b.length;
  let prev2: number[] = [];
  let prev: number[] = Array.from({ length: lb + 1 }, (_, j) => j);
  for (let i = 1; i <= la; i++) {
    const cur: number[] = [i];
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, (prev2[j - 2] ?? 0) + 1);
      }
      cur[j] = v;
    }
    prev2 = prev;
    prev = cur;
  }
  return prev[lb] ?? max + 1;
}

function allowedEdits(len: number): number {
  if (len >= 8) return 2;
  if (len >= 4) return 1;
  return 0;
}

/** Score of one query token against the tokens of a phrase: 1 exact, 0.9 prefix (last query token only), 0.75 typo, else 0. */
function tokenScore(q: string, isLast: boolean, phraseTokens: string[]): number {
  let best = 0;
  const edits = allowedEdits(q.length);
  for (const p of phraseTokens) {
    if (p === q) return 1;
    if (isLast && q.length >= 2 && p.startsWith(q)) best = Math.max(best, 0.9);
    else if (edits > 0 && osa(q, p, edits) <= edits) best = Math.max(best, 0.75);
  }
  return best;
}

function phraseScore(p: IndexedPhrase, qJoined: string, qTokens: string[]): number {
  const strong = p.field === 'title' || p.field === 'synonym';
  if (strong) {
    if (p.joined === qJoined) return p.field === 'title' ? 100 : 96;
    if (p.joined.startsWith(qJoined)) return 85;
  }
  let sum = 0;
  for (let i = 0; i < qTokens.length; i++) {
    const s = tokenScore(qTokens[i] as string, i === qTokens.length - 1, p.tokens);
    if (s === 0) return 0;
    sum += s;
  }
  const mean = sum / qTokens.length;
  if (strong) return 60 + 20 * mean;
  if (p.field === 'keyword') return 45 + 15 * mean;
  return 25 + 10 * mean;
}

const KIND_RANK = { screen: 0, action: 1, report: 2 } as const;

/** One hit per entry: the entry's score is its best phrase score. */
export function searchFeatures(index: FeatureIndex, query: string, options: SearchOptions): SearchResult {
  const qTokens = tokenise(query);
  if (qTokens.length === 0) return { exact: false, total: 0, hits: [] };
  const qJoined = qTokens.join(' ');
  const limit = options.limit ?? 20;

  const hits: FeatureHit[] = [];
  for (const item of index.items) {
    if (options.isVisible && !options.isVisible(item.entry)) continue;
    let best: { score: number; phrase: IndexedPhrase } | undefined;
    for (const phrase of item.phrases) {
      const score = phraseScore(phrase, qJoined, qTokens);
      if (score >= 30 && (!best || score > best.score)) best = { score, phrase };
    }
    if (best) {
      hits.push({
        entry: item.entry,
        score: best.score,
        matched: { text: best.phrase.text, language: best.phrase.language, field: best.phrase.field },
      });
    }
  }

  hits.sort(
    (a, b) =>
      b.score - a.score ||
      KIND_RANK[a.entry.kind] - KIND_RANK[b.entry.kind] ||
      categoryOrder(a.entry.portal, a.entry.category) - categoryOrder(b.entry.portal, b.entry.category) ||
      a.entry.text[options.language].title.localeCompare(b.entry.text[options.language].title),
  );

  const top = hits[0];
  const exact = !!top && top.score >= 96 && (top.matched.field === 'title' || top.matched.field === 'synonym');
  return { exact, total: hits.length, hits: hits.slice(0, limit) };
}

export { normalisePhrase };
