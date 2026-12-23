#!/usr/bin/env node
// Every locale must have exactly the English keys and the same {{placeholders}}. Plain Node, no dependencies.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'shared', 'i18n', 'locales');
const flatten = (tree, prefix = '', out = {}) => {
  for (const [key, value] of Object.entries(tree)) {
    if (value !== null && typeof value === 'object') flatten(value, `${prefix}${key}.`, out);
    else out[prefix + key] = String(value);
  }
  return out;
};
const load = (lng, file) => flatten(JSON.parse(readFileSync(join(root, lng, file), 'utf8')));
const holes = (text) =>
  [...text.matchAll(/\{\{\s*(\w+)/g)]
    .map((m) => m[1])
    .sort()
    .join();

const problems = [];
let total = 0;
const files = readdirSync(join(root, 'en')).filter((f) => f.endsWith('.json'));
for (const lng of readdirSync(root).filter((l) => l !== 'en')) {
  for (const file of files) {
    const en = load('en', file);
    const other = load(lng, file);
    for (const key of new Set([...Object.keys(en), ...Object.keys(other)])) {
      total += 1;
      if (!(key in other)) problems.push(`${lng}/${file}: missing "${key}"`);
      else if (!(key in en)) problems.push(`${lng}/${file}: extra "${key}"`);
      else if (holes(en[key]) !== holes(other[key])) problems.push(`${lng}/${file}: placeholders differ for "${key}"`);
    }
  }
}
problems.forEach((p) => console.error(`  FAIL ${p}`));
console.log(`${total} keys, ${problems.length} problem(s)`);
process.exit(problems.length > 0 ? 1 : 0);
