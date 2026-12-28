/**
 * Changes the colour the product ships with: `pnpm theme:color "#1D4ED8"`, or a ready-made name such as `blue`.
 * Rewrites the shipped brand files. The website and the phone app read the web file, so they follow.
 * A running installation keeps its colours in the database: change those in the admin portal, Branding, Theme colour.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { assertBrand } from '../src/brand.js';
import { THEME_COLORS, withThemeColor } from '../src/palette.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const BRAND_FILES = [
  'Frontend/web/src/app/theme/brands/default.json',
  'Frontend/admin/src/app/theme/brands/default.json',
  'Frontend/mobile/src/shared/brand/default.json',
];
const PHONE_FILE = 'Frontend/mobile/app.json';

const asked = process.argv[2] ?? '';
const hex = THEME_COLORS.find((color) => color.id === asked.toLowerCase())?.value ?? asked;
if (!/^#[0-9a-f]{6}$/i.test(hex)) {
  console.error(`Give a colour as #RRGGBB or one of: ${THEME_COLORS.map((color) => color.id).join(', ')}.`);
  process.exit(1);
}

let primary = hex;
for (const file of BRAND_FILES) {
  const brand: unknown = JSON.parse(readFileSync(root + file, 'utf8'));
  assertBrand(brand, file);
  const next = withThemeColor(brand, hex);
  primary = next.colors.primary;
  writeFileSync(root + file, `${JSON.stringify(next, null, 2)}\n`);
  process.stdout.write(`${file}: ${primary}\n`);
}
// The backing colour of the phone app's icon.
const phone = readFileSync(root + PHONE_FILE, 'utf8');
writeFileSync(root + PHONE_FILE, phone.replace(/("backgroundColor": ")#[0-9a-fA-F]{6}"/, `$1${primary}"`));
