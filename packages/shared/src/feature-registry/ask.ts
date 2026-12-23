import { tokenise } from './normalise.js';
import { FEATURE_LANGUAGES } from './types.js';
import type { FeatureEntry } from './types.js';

/**
 * Finds the guides that answer a typed question (M24). `searchFeatures` needs every typed word to match, which suits a
 * search box; a question carries extra words, so here each word counts by how rare it is across the guides. Pure.
 */
const QUESTION_WORDS = [
  'can', 'could', 'should', 'would', 'what', 'when', 'why', 'which', 'who', 'does', 'did', 'want', 'need', 'tell', 'about', 'help', 'with', 'from', 'it', 'this', 'that', 'be', 'am', 'are', 'you', 'we', 'our',
  'on', 'at', 'by', 'or', 'if', 'not', 'get', 'have', 'has', 'use', 'work',
  'mujhe', 'kya', 'kare', 'karen', 'karu', 'karna', 'chahiye', 'se', 'par', 'hota', 'hoti', 'main', 'hum', 'aur', 'ya', 'banaye', 'banao', 'banana', 'jode', 'jodo', 'dekhe', 'dekho', 'karo', 'dale',
  'मुझे', 'क्या', 'करें', 'करूं', 'करना', 'करूँ', 'चाहिए', 'से', 'पर', 'मैं', 'हम', 'और', 'या', 'कैसे', 'होता', 'होती', 'बनाएँ', 'बनाये', 'जोड़ें', 'देखें',
];
const IGNORED = new Set(QUESTION_WORDS.flatMap((w) => tokenise(w)));

const WEIGHT = { title: 1, synonym: 0.9, keyword: 0.8, description: 0.45, guide: 0.25 } as const;
/** Below this share of the question's weight nothing is offered: no answer is better than a wrong one. */
const MIN_COVERAGE = 0.45;
const PHRASE_BONUS = 0.35;
/** Word for word, so "who owes me" (money coming in) is told apart from "whom I owe". */
const EXACT_WORDS_BONUS = 0.1;

interface AskItem {
  entry: FeatureEntry;
  weights: Map<string, number>;
  phrases: string[][];
  /** Titles and synonyms as typed. */
  exact: string[];
}
const spoken = (text: string): string => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim()} `;

export interface AskIndex {
  items: AskItem[];
  rarity: Map<string, number>;
}

export function buildAskIndex(entries: readonly FeatureEntry[]): AskIndex {
  const items = entries.map((entry): AskItem => {
    const weights = new Map<string, number>();
    const phrases: string[][] = [];
    const exact: string[] = [];
    const add = (text: string, weight: number): string[] => {
      const tokens = tokenise(text);
      for (const token of tokens) weights.set(token, Math.max(weights.get(token) ?? 0, weight));
      return tokens;
    };
    for (const language of FEATURE_LANGUAGES) {
      const t = entry.text[language];
      phrases.push(add(t.title, WEIGHT.title), ...t.synonyms.map((s) => add(s, WEIGHT.synonym)));
      exact.push(...[t.title, ...t.synonyms].map(spoken).filter((p) => p.trim().includes(' ')));
      for (const k of t.keywords ?? []) add(k, WEIGHT.keyword);
      add(t.description, WEIGHT.description);
      for (const step of t.guide?.steps ?? []) add(step, WEIGHT.guide);
    }
    return { entry, weights, phrases: phrases.filter((p) => p.length > 0), exact };
  });
  const seen = new Map<string, number>();
  for (const item of items) for (const token of item.weights.keys()) seen.set(token, (seen.get(token) ?? 0) + 1);
  const rarity = new Map([...seen].map(([token, n]) => [token, Math.log(1 + items.length / n)]));
  return { items, rarity };
}

export interface AskHit {
  entry: FeatureEntry;
  score: number;
}

/** Best first. A word no guide knows counts as very rare, so a question about something else falls below the bar. */
export function rankForQuestion(index: AskIndex, question: string, options: { isVisible: (entry: FeatureEntry) => boolean; limit: number }): AskHit[] {
  const tokens = [...new Set(tokenise(question))].filter((t) => !IGNORED.has(t));
  if (tokens.length === 0) return [];
  const unknown = Math.log(1 + index.items.length);
  const rarityOf = (token: string): number => index.rarity.get(token) ?? unknown;
  const total = tokens.reduce((sum, t) => sum + rarityOf(t), 0);
  const asked = new Set(tokens);
  const sentence = spoken(question);
  const hits: AskHit[] = [];
  for (const item of index.items) {
    if (!options.isVisible(item.entry)) continue;
    const matched = tokens.reduce((sum, t) => sum + rarityOf(t) * (item.weights.get(t) ?? 0), 0) / total;
    // A whole title or synonym inside the question is the strongest sign of what is being asked.
    const phrase = item.phrases.reduce((best, p) => (p.every((t) => asked.has(t)) ? Math.max(best, p.reduce((sum, t) => sum + rarityOf(t), 0)) : best), 0) / total;
    const score = matched + PHRASE_BONUS * Math.min(1, phrase) + (item.exact.some((p) => sentence.includes(p)) ? EXACT_WORDS_BONUS : 0);
    if (score >= MIN_COVERAGE) hits.push({ entry: item.entry, score });
  }
  return hits.sort((a, b) => b.score - a.score || a.entry.id.localeCompare(b.entry.id)).slice(0, options.limit);
}
