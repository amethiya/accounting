import type { PortalUploadKind } from '@books/shared';
import { FileText, Landmark, ReceiptText, ShoppingBag, ShoppingCart } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export const PAPER_KIND_ICONS: Record<PortalUploadKind, LucideIcon> = {
  sales_bill: ShoppingCart,
  purchase_bill: ShoppingBag,
  expense: ReceiptText,
  bank_statement: Landmark,
  other: FileText,
};

export function PaperKindIcon({ kind, className = 'h-4 w-4 shrink-0 text-text-muted' }: { kind: PortalUploadKind; className?: string }) {
  const Icon = PAPER_KIND_ICONS[kind];
  return <Icon aria-hidden="true" className={className} />;
}
