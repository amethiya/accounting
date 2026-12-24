#!/usr/bin/env node
// Verifies every non-English locale matches English (T-0501 F3). Plain Node, no dependencies.
//
//   - the key set must equal `en` exactly (missing or extra keys fail, and are named)
//   - the `{{placeholders}}` of every key must match `en`'s (a mismatch fails)
//
// Values identical to `en` are counted as "untranslated". That is information, not a failure.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'shared', 'i18n', 'locales');
const BASE = 'en';

/** Flattens nested JSON to `{ 'a.b.c': 'value' }`. */
function flatten(tree, prefix = '', out = {}) {
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object') flatten(value, path, out);
    else out[path] = String(value);
  }
  return out;
}

const placeholders = (text) => [...text.matchAll(/\{\{\s*([^},\s]+)[^}]*\}\}/g)].map((m) => m[1]).sort();
const load = (lng, file) => flatten(JSON.parse(readFileSync(join(root, lng, file), 'utf8')));

const files = readdirSync(join(root, BASE)).filter((f) => f.endsWith('.json'));
const locales = readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== BASE)
  .map((d) => d.name);

let failures = 0;
const fail = (message) => {
  failures += 1;
  console.error(`  FAIL ${message}`);
};

for (const lng of locales) {
  console.log(`${lng}/`);
  let total = 0;
  let same = 0;
  for (const file of files) {
    const ns = file.replace(/\.json$/, '');
    if (!existsSync(join(root, lng, file))) {
      fail(`${lng}/${file}: file is missing`);
      continue;
    }
    const base = load(BASE, file);
    const other = load(lng, file);
    for (const key of Object.keys(base)) {
      if (!(key in other)) {
        fail(`${lng}/${file}: missing key "${ns}:${key}"`);
        continue;
      }
      total += 1;
      if (other[key] === base[key]) same += 1;
      const a = placeholders(base[key]).join(',');
      const b = placeholders(other[key]).join(',');
      if (a !== b) fail(`${lng}/${file}: placeholders differ for "${ns}:${key}" (en: {{${a}}}, ${lng}: {{${b}}})`);
    }
    for (const key of Object.keys(other)) {
      if (!(key in base)) fail(`${lng}/${file}: extra key "${ns}:${key}" is not in en`);
    }
  }
  for (const file of readdirSync(join(root, lng)).filter((f) => f.endsWith('.json'))) {
    if (!files.includes(file)) fail(`${lng}/${file}: extra file is not in en`);
  }
  console.log(`  ${total} keys, ${same} untranslated (identical to en)`);
}


// ---- T-0503: the placeholders of every API reason / validation code must be names the wire declares.
// Parsed from the shared contract's source, so this stays a plain Node script with no build step.
const sharedSrc = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'packages', 'shared', 'src');
function declaredParams(file, interfaceName) {
  const text = readFileSync(join(sharedSrc, file), 'utf8');
  const start = text.indexOf(`export interface ${interfaceName}`);
  const body = text.slice(start, text.indexOf('\n}', start));
  const out = {};
  for (const m of body.matchAll(/^\s+([A-Z0-9_]+): \{([^}]*)\};/gm)) {
    out[m[1]] = [...m[2].matchAll(/(\w+)\??:/g)].map((p) => p[1]);
  }
  return out;
}
const declared = {
  'errors.json': { prefix: 'reason.', params: declaredParams('error-reasons.ts', 'ReasonsWithParams') },
  'validation.json': { prefix: 'code.', params: declaredParams('validation-codes.ts', 'ValidationParams') },
};
for (const [file, { prefix, params }] of Object.entries(declared)) {
  if (!existsSync(join(root, BASE, file))) continue;
  for (const [key, text] of Object.entries(load(BASE, file))) {
    if (!key.startsWith(prefix)) continue;
    const wire = key.slice(prefix.length).replace(/_(one|other)$/, '');
    const allowed = params[wire] ?? [];
    for (const name of placeholders(text)) {
      if (!allowed.includes(name)) fail(`${BASE}/${file}: "${key}" uses {{${name}}}, which the wire contract does not declare for ${wire}`);
    }
  }
}

// ---- T-1307: the API's own locales (e-mail and printed documents) follow the same rules as the web's.
const apiRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'Backend', 'api', 'src', 'i18n', 'locales');
if (existsSync(join(apiRoot, BASE))) {
  const apiLoad = (lng, file) => flatten(JSON.parse(readFileSync(join(apiRoot, lng, file), 'utf8')));
  const apiFiles = readdirSync(join(apiRoot, BASE)).filter((f) => f.endsWith('.json'));
  for (const lng of readdirSync(apiRoot, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== BASE).map((d) => d.name)) {
    console.log(`api ${lng}/`);
    let total = 0;
    for (const file of apiFiles) {
      if (!existsSync(join(apiRoot, lng, file))) {
        fail(`api ${lng}/${file}: file is missing`);
        continue;
      }
      const base = apiLoad(BASE, file);
      const other = apiLoad(lng, file);
      for (const key of Object.keys(base)) {
        if (!(key in other)) fail(`api ${lng}/${file}: missing key "${key}"`);
        else {
          total += 1;
          if (placeholders(base[key]).join(',') !== placeholders(other[key]).join(',')) fail(`api ${lng}/${file}: placeholders differ for "${key}"`);
        }
      }
      for (const key of Object.keys(other)) if (!(key in base)) fail(`api ${lng}/${file}: extra key "${key}" is not in en`);
    }
    console.log(`  ${total} keys`);
  }
}

if (failures > 0) {
  console.error(`\ni18n:check failed with ${failures} problem${failures === 1 ? '' : 's'}.`);
  process.exit(1);
}
console.log('\ni18n:check passed.');
