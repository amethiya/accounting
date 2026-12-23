import { FileSpreadsheet, FileText, Image as ImageIcon } from 'lucide-react';

export function FileTypeIcon({ contentType }: { contentType: string }) {
  const Icon = contentType.startsWith('image/') ? ImageIcon : /sheet|excel|csv/.test(contentType) ? FileSpreadsheet : FileText;
  return <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-text-muted" />;
}
