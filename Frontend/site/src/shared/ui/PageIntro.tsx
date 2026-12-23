import type { ReactNode } from 'react';

export function PageIntro({ title, lead, children }: { title: string; lead?: string; children?: ReactNode }) {
  return (
    <header className="page pb-12 pt-16 md:pb-16 md:pt-24">
      <h1 className="max-w-[22ch] text-h1 font-semibold text-text">{title}</h1>
      {lead ? <p className="mt-6 max-w-prose text-lead text-text-muted">{lead}</p> : null}
      {children}
    </header>
  );
}
