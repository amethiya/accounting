import type { EntryRuleType } from '@books/shared';

import { useEntryRules } from './entryRules.js';
import type { BlobDownload } from '../../../shared/api/client.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError } from '../../../shared/i18n/index.js';
import { printPdf } from '../../../shared/lib/print.js';
import { toast } from '../../../shared/ui/index.js';

/**
 * Prints an entry as soon as it is posted, when the company asked for that (T-6502). The entry stands whatever the printer
 * does, so a failure to print is only said.
 */
export function usePrintAfterSave(type: EntryRuleType, permission: string, enabled = true): (load: () => Promise<BlobDownload>) => void {
  const { printAfterSave } = useEntryRules(type, enabled);
  const canPrint = usePermission(permission);
  return (load) => {
    if (printAfterSave && canPrint) printPdf(load).catch((error: unknown) => toast({ tone: 'danger', title: translateApiError(error) }));
  };
}
