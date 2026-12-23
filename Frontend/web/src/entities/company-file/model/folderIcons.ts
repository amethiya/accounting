import type { FileFolder } from '@books/shared';
import {
  BadgeCheck,
  ChartNoAxesCombined,
  Folder,
  Handshake,
  Inbox,
  Landmark,
  MessagesSquare,
  Percent,
  ReceiptIndianRupee,
  ReceiptText,
  ScrollText,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export const FOLDER_ICONS: Record<FileFolder, LucideIcon> = {
  registration: BadgeCheck,
  tax_returns: ScrollText,
  financials: ChartNoAxesCombined,
  agreements: Handshake,
  loans: Landmark,
  insurance: ShieldCheck,
  other: Folder,
  purchase_papers: ShoppingBag,
  expense_receipts: ReceiptText,
  bank_statements: ReceiptIndianRupee,
  gst_2b: Percent,
  request_files: MessagesSquare,
  customer_uploads: Inbox,
};
