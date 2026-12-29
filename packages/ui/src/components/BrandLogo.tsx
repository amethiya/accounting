import { useState } from 'react';

import { cn } from '../lib/cn.js';

/** Our own logo is a coloured tile, and its sign alone is in a second file. */
const OWN_LOGO_FOLDER = '/brands/default/';

export interface BrandLogoProps {
  src: string;
  alt: string;
  /** The person chose a colour combination: our own tile takes its second colour. A partner's logo never changes. */
  tinted?: boolean;
  /** On the dark sidebar: a partner's logo sits on a light tile, so a dark logo stays visible. */
  onInk?: boolean;
  className?: string;
}

/** The brand's logo. It hides itself when the picture fails to load, rather than showing a broken icon. */
export function BrandLogo({ src, alt, tinted = false, onInk = false, className }: BrandLogoProps) {
  const [failed, setFailed] = useState(false);
  const own = src.startsWith(OWN_LOGO_FOLDER);
  if (failed) return null;
  if (own && tinted) {
    const mask = `url(${OWN_LOGO_FOLDER}mark.svg) center / contain no-repeat`;
    return (
      <span role="img" aria-label={alt} className={cn('block rounded-md bg-accent', className)}>
        <span aria-hidden="true" className="block h-full w-full bg-accent-foreground" style={{ mask, WebkitMask: mask }} />
      </span>
    );
  }
  return <img src={src} alt={alt} className={cn(className, onInk && 'rounded-md', onInk && !own && 'bg-surface p-1')} onError={() => setFailed(true)} />;
}
