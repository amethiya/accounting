import type { FeatureCategory } from './categories.js';
import { normalisePhrase } from './normalise.js';
import { FEATURE_LANGUAGES } from './types.js';
import type { FeatureEntry } from './types.js';
import { COMPANY_FEATURES } from '../settings/registry.js';

export interface RegistryIssue {
  code: string;
  entryId: string;
  detail: string;
}

const KNOWN_GATES: ReadonlySet<string> = new Set(COMPANY_FEATURES.map((f) => f.key));

export function validateRegistry(entries: readonly FeatureEntry[], categories: readonly FeatureCategory[]): RegistryIssue[] {
  const issues: RegistryIssue[] = [];
  const add = (code: string, entryId: string, detail: string) => issues.push({ code, entryId, detail });

  const ids = new Map<string, FeatureEntry>();
  const routes = new Map<string, string>(); // `${portal}:${route}` -> entry id
  const phrases = new Map<string, string>(); // `${portal}:${phrase}` -> entry id
  for (const e of entries) {
    if (ids.has(e.id)) add('ID_DUPLICATE', e.id, 'id is used by more than one entry');
    ids.set(e.id, e);
  }

  for (const e of entries) {
    if (!e.id.startsWith(`${e.portal}.`)) add('ID_PREFIX', e.id, `id must start with "${e.portal}."`);
    if (!categories.some((c) => c.portal === e.portal && c.id === e.category)) {
      add('CATEGORY_INVALID', e.id, `category "${e.category}" is not valid for portal ${e.portal}`);
    }

    const all = e.route === null ? [] : [e.route, ...(e.aliasRoutes ?? [])];
    for (const r of all) {
      if (!r.startsWith('/') || r.includes(':') || r.includes('*')) add('ROUTE_INVALID', e.id, `route "${r}" must start with / and be static`);
      const key = `${e.portal}:${r}`;
      const owner = routes.get(key);
      if (owner && owner !== e.id) add('ROUTE_DUPLICATE', e.id, `route "${r}" also belongs to ${owner}`);
      routes.set(key, e.id);
    }
    if (e.status === 'available' && e.route === null) add('ROUTE_MISSING', e.id, 'available entry needs a route');
    if (e.featureGate && !KNOWN_GATES.has(e.featureGate)) add('GATE_UNKNOWN', e.id, `unknown feature gate "${e.featureGate}"`);
    for (const rel of [...(e.related ?? []), ...(e.interimFeatureId ? [e.interimFeatureId] : [])]) {
      const target = ids.get(rel);
      if (!target || target.portal !== e.portal) add('REF_UNKNOWN', e.id, `referenced id "${rel}" does not exist in portal ${e.portal}`);
    }

    for (const lang of FEATURE_LANGUAGES) {
      const t = e.text[lang] as typeof e.text.en | undefined;
      if (!t) {
        add('TEXT_MISSING', e.id, `missing ${lang} text`);
        continue;
      }
      if (!t.title.trim()) add('TITLE_EMPTY', e.id, `${lang} title is empty`);
      if (!t.description.trim()) add('DESCRIPTION_EMPTY', e.id, `${lang} description is empty`);
      if (t.description.length > 160) add('DESCRIPTION_LONG', e.id, `${lang} description is ${t.description.length} chars (max 160)`);
      const minSyn = lang === 'en' ? 3 : 2;
      if (t.synonyms.length < minSyn) add('SYNONYMS_FEW', e.id, `${lang} needs at least ${minSyn} synonyms`);
      if (e.status === 'planned' && !t.plannedNote?.trim()) add('PLANNED_NOTE', e.id, `planned entry needs ${lang} plannedNote`);
      if (e.status === 'available' && e.kind !== 'report') {
        const steps = t.guide?.steps ?? [];
        if (steps.length < 3 || steps.length > 6) add('GUIDE_STEPS', e.id, `${lang} guide needs 3-6 steps (has ${steps.length})`);
        steps.forEach((s, i) => {
          if (s.length > 160) add('GUIDE_STEP_LONG', e.id, `${lang} step ${i + 1} is ${s.length} chars (max 160)`);
        });
        if ((t.guide?.tips?.length ?? 0) > 4) add('GUIDE_TIPS', e.id, `${lang} guide has more than 4 tips`);
      }
      for (const text of [t.title, ...t.synonyms]) {
        const p = normalisePhrase(text);
        if (!p) continue;
        const key = `${e.portal}:${p}`;
        const owner = phrases.get(key);
        if (owner && owner !== e.id) add('PHRASE_AMBIGUOUS', e.id, `phrase "${text}" also points at ${owner}`);
        else phrases.set(key, e.id);
      }
    }
  }
  return issues;
}
