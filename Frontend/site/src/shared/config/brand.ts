import { assertBrand } from '@books/theme/core';
import type { Brand } from '@books/theme/core';
import brandFile from '@brands/default.json';

function load(value: unknown): Brand {
  assertBrand(value, 'default');
  return value;
}

/** The platform's own brand: product name, colours, font (HANDOFF §7.3). */
export const brand: Brand = load(brandFile);
