import { brand } from '../config/brand.js';

/** The open-book mark, drawn inline so it follows the theme, beside the product name from the brand file. */
export function BrandMark() {
  return (
    <span className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-text">
      <svg viewBox="0 0 32 32" className="h-7 w-7 text-primary" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="26" height="24" rx="4" />
        <path d="M16 6.5v21M9.5 6.5C6.9 6.5 5 7.7 5 9.5v17c0-1.6 1.6-2.8 4.5-2.8H16M22.5 6.5c2.6 0 4.5 1.2 4.5 3v17c0-1.6-1.6-2.8-4.5-2.8H16" />
      </svg>
      {brand.name}
    </span>
  );
}
