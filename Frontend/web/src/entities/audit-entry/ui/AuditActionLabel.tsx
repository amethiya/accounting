import { useAuditLabels } from '../lib/labels.js';

export interface AuditActionLabelProps {
  action: string;
  className?: string;
}

/** The readable name of an audit action (D6); the raw name stays available as a tooltip for support. */
export function AuditActionLabel({ action, className }: AuditActionLabelProps) {
  const labels = useAuditLabels();
  return (
    <span className={className} title={action}>
      {labels.action(action)}
    </span>
  );
}
