// Hindi must have exactly English's keys and placeholders.
import { readFileSync } from 'node:fs';

const load = (lng) => JSON.parse(readFileSync(new URL(`../src/shared/i18n/locales/${lng}.json`, import.meta.url), 'utf8'));
const flat = (tree, prefix = '', out = {}) => {
  for (const [k, v] of Object.entries(tree)) typeof v === 'object' ? flat(v, `${prefix}${k}.`, out) : (out[prefix + k] = v);
  return out;
};
const slots = (text) => (text.match(/\{\{\w+\}\}/g) ?? []).sort().join();
// The app's own text, and `terms`: names and messages for what the server sends (errors, document types, alerts).
const all = (lng) => ({ ...flat(load(lng)), ...flat(load(`terms.${lng}`), 'terms:') });
const en = all('en');
const hi = all('hi');
const problems = [...new Set([...Object.keys(en), ...Object.keys(hi)])].filter((k) => !(k in en) || !(k in hi) || slots(en[k]) !== slots(hi[k]));
if (problems.length) {
  console.error(`Locale mismatch: ${problems.join(', ')}`);
  process.exit(1);
}
console.log(`${Object.keys(en).length} keys match.`);
