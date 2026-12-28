import logo from '@brand-assets/logo.svg';

import { brand } from '../config/brand.js';

/** The product's logo, the same file the app uses, beside the product name from the brand file. */
export function BrandMark() {
  return (
    <span className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-text">
      <img src={logo} alt="" className="h-7 w-7 shrink-0" />
      {brand.name}
    </span>
  );
}
