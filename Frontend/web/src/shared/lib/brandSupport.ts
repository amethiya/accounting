import type { BrandMeta } from '../hooks/useTheme.js';

export interface SupportLink {
  kind: 'email' | 'phone' | 'url';
  label: string;
  href: string;
  /** Extra anchor attributes (external links open safely in a new tab). */
  attrs: { target?: '_blank'; rel?: 'noopener noreferrer' };
}

/** The support contacts a brand carries, as safe links. Empty when it has none (the UI then renders nothing). */
export function supportLinks(support: BrandMeta['support']): SupportLink[] {
  const links: SupportLink[] = [];
  if (support.url && /^https?:\/\//i.test(support.url)) links.push({ kind: 'url', label: support.url.replace(/^https?:\/\//i, ''), href: support.url, attrs: { target: '_blank', rel: 'noopener noreferrer' } });
  if (support.email) links.push({ kind: 'email', label: support.email, href: `mailto:${support.email}`, attrs: {} });
  if (support.phone) links.push({ kind: 'phone', label: support.phone, href: `tel:${support.phone.replace(/[^\d+]/g, '')}`, attrs: {} });
  return links;
}
