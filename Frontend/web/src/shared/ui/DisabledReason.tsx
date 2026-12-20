import { Tooltip } from "@books/ui";
import type { ReactNode } from "react";

/**
 * Explains why a button is disabled (T-4215 D2). Browsers fire no hover or focus on a disabled button, so the tooltip hangs on a
 * focusable wrapper instead; the disabled button inside gets no pointer events so the wrapper receives hover. With no `reason`
 * the children render unchanged.
 */
export function DisabledReason({
  reason,
  children,
}: {
  reason: string | undefined;
  children: ReactNode;
}) {
  if (!reason) return <>{children}</>;
  return (
    <Tooltip content={reason}>
      <span
        tabIndex={0}
        aria-label={reason}
        className="inline-flex rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&>*]:pointer-events-none"
      >
        {children}
      </span>
    </Tooltip>
  );
}
