import { Lightbulb } from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';

import { Alert } from './Alert.js';
import type { BreadcrumbLinkProps } from './Breadcrumbs.js';
import { cn } from '../lib/cn.js';
import { useUiText } from '../text/useUiText.js';

export interface GuideRelatedItem {
  id: string;
  label: string;
  description?: string;
  to: string;
}

export interface GuidePanelProps {
  title: ReactNode;
  description?: ReactNode;
  /** A status chip next to the title (e.g. "Coming soon"). */
  status?: ReactNode;
  /** Ordered steps; each gets a number badge. */
  steps: ReactNode[];
  tips?: ReactNode[];
  /** A planned note or turned-off message. */
  note?: ReactNode;
  related?: GuideRelatedItem[];
  /** The portal's router link; packages/ui has no router. */
  linkComponent: ComponentType<BreadcrumbLinkProps>;
  /** Called after a related link is activated (the portal keeps the panel in sync). */
  onRelatedNavigate?: (item: GuideRelatedItem) => void;
  /** Footer actions. */
  actions?: ReactNode;
  /** Hides the title block when a drawer header already shows it. */
  hideTitle?: boolean;
  className?: string;
}

/**
 * The "How to use" content block shared by both portals: purpose, numbered steps, tips and related
 * features. Presentational and router-free; headings come from `UiText.guide`.
 */
export function GuidePanel({
  title,
  description,
  status,
  steps,
  tips,
  note,
  related,
  linkComponent: Link,
  onRelatedNavigate,
  actions,
  hideTitle = false,
  className,
}: GuidePanelProps) {
  const text = useUiText();
  return (
    <div className={cn('flex flex-col gap-6', className)}>
      <div className="flex flex-col gap-2">
        {hideTitle ? null : (
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-text">{title}</h2>
            {status}
          </div>
        )}
        {hideTitle && status ? <div className="flex flex-wrap items-center gap-2">{status}</div> : null}
        {description ? <p className="text-sm text-text-muted">{description}</p> : null}
      </div>

      {note ? <Alert tone="info" title={note} /> : null}

      {steps.length > 0 ? (
        <section aria-labelledby="guide-steps-heading" className="flex flex-col gap-3">
          <h3 id="guide-steps-heading" className="text-sm font-semibold text-text">
            {text.guide.steps}
          </h3>
          <ol className="flex flex-col gap-3">
            {steps.map((step, index) => (
              <li key={index} className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-xs font-semibold text-primary"
                >
                  {index + 1}
                </span>
                <span className="min-w-0 pt-0.5 text-sm text-text">{step}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {tips && tips.length > 0 ? (
        <section aria-labelledby="guide-tips-heading" className="flex flex-col gap-2 rounded-md bg-surface-muted p-4">
          <h3 id="guide-tips-heading" className="text-sm font-semibold text-text">
            {text.guide.tips}
          </h3>
          <ul className="flex flex-col gap-2">
            {tips.map((tip, index) => (
              <li key={index} className="flex items-start gap-2 text-sm text-text">
                <Lightbulb aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span className="min-w-0">{tip}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {related && related.length > 0 ? (
        <section aria-labelledby="guide-related-heading" className="flex flex-col gap-2">
          <h3 id="guide-related-heading" className="text-sm font-semibold text-text">
            {text.guide.related}
          </h3>
          <ul className="flex flex-col gap-1">
            {related.map((item) => (
              // Click bubbles up from the link (mouse and keyboard activation alike).
              <li key={item.id} onClick={() => onRelatedNavigate?.(item)}>
                <Link
                  to={item.to}
                  className="flex flex-col rounded-md border border-border px-3 py-2 transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="text-sm font-medium text-text">{item.label}</span>
                  {item.description ? (
                    <span className="text-xs text-text-muted">{item.description}</span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
