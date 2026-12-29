import { CheckCircle2, Circle } from 'lucide-react';
import type { ReactNode } from 'react';

/** One step of getting an outside company's account to work: done or not, what it is, and its buttons. */
export function SetupStep({ done, state, title, text, children }: { done: boolean; state: string; title: string; text: string; children: ReactNode }) {
  const Icon = done ? CheckCircle2 : Circle;
  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${done ? 'text-success' : 'text-text-muted'}`} aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-medium text-text">
            {title}
            <span className="sr-only"> ({state})</span>
          </p>
          <p className="text-sm text-text-muted">{text}</p>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2 pl-8 sm:pl-0">{children}</div>
    </li>
  );
}
