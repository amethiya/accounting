import type { FeatureCategory, FeatureEntry, FeaturePortal } from '@books/shared/feature-registry';

/** Synonym phrases an entry carries across both languages (the search index's raw material). */
export function phraseCount(entry: FeatureEntry): number {
  return Object.values(entry.text).reduce((sum, text) => sum + text.synonyms.length, 0);
}

export interface CategoryRow {
  id: string;
  label: string;
  entries: number;
  planned: number;
  average: number;
}

export interface Coverage {
  web: number;
  admin: number;
  total: number;
  planned: number;
  available: number;
  phrases: number;
  average: number;
  byPortal: Record<FeaturePortal, CategoryRow[]>;
  fewest: { entry: FeatureEntry; phrases: number }[];
  comingSoon: FeatureEntry[];
}

/** Everything the Coverage tab shows, derived from the registry alone (no server data). */
export function computeCoverage(
  web: readonly FeatureEntry[],
  admin: readonly FeatureEntry[],
  categories: Record<FeaturePortal, readonly FeatureCategory[]>,
  language: 'en' | 'hi',
): Coverage {
  const all = [...web, ...admin];
  const phrases = all.reduce((sum, entry) => sum + phraseCount(entry), 0);
  const rows = (entries: readonly FeatureEntry[], portal: FeaturePortal): CategoryRow[] =>
    categories[portal]
      .map((category) => {
        const inside = entries.filter((entry) => entry.category === category.id);
        const total = inside.reduce((sum, entry) => sum + phraseCount(entry), 0);
        return {
          id: category.id,
          label: category.label[language],
          entries: inside.length,
          planned: inside.filter((entry) => entry.status === 'planned').length,
          average: inside.length === 0 ? 0 : total / inside.length,
        };
      })
      .filter((row) => row.entries > 0);
  const planned = all.filter((entry) => entry.status === 'planned');
  return {
    web: web.length,
    admin: admin.length,
    total: all.length,
    planned: planned.length,
    available: all.length - planned.length,
    phrases,
    average: all.length === 0 ? 0 : phrases / all.length,
    byPortal: { web: rows(web, 'web'), admin: rows(admin, 'admin') },
    fewest: all
      .map((entry) => ({ entry, phrases: phraseCount(entry) }))
      .sort((a, b) => a.phrases - b.phrases || a.entry.id.localeCompare(b.entry.id))
      .slice(0, 10),
    comingSoon: planned,
  };
}
